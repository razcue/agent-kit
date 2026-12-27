---
name: commit-free
description: Use BEFORE any git commit and whenever the user asks for a commit message — "commit", "give me a commit message", "commit as WIP", "one commit for all", "save this work", or a spec/feature is done. Runs preflight, writes the message in the project's learned style (no fixed convention), then commits within the git flow or hands over the exact command.
---

# Commit — the project's own style

Scripts folder: in the session context (`commit.mjs`, `preflight.mjs`). This project has no commit convention or commitlint; the style comes from its history.

## 1. Preflight
Run `node <scripts>/preflight.mjs`. Any **violation** (e.g. a `.env` file staged) → stop, report it, and give no commit command until it is resolved. Fix it only if the user agrees; a missing test is written, not waived, unless the user confirms the reason. Mention warnings in one line.

## 2. Style — learn it once
Read `.knowledge/stack/commit-style.md`. If it is missing and the repository has commits, run `git log -20 --format='%s%n%b%n---'` and write that entry (`knowledge` skill, type `rule`): header shape (prefixes, tense, capitals, length), language, body length (none, one line, bullets), and how domain terms are written. From then on follow the entry; never re-read the log for style. If the user corrects a message ("shorter", "English"), update the entry. No commits yet → no entry; use the defaults below.

**Defaults** (no entry): an imperative summary line ≤ 72 characters, a blank line, then a short body only when the why isn't obvious.

## 3. What goes in
- `git status --short` and `node <scripts>/commit.mjs draft [--staged]` (files grouped by area).
- One logical change per commit; propose separate commits for unrelated areas. "One commit for all" → one commit, the body lists the areas.
- **WIP** ("commit as WIP so I can switch branches"): start the summary with `WIP:` and say what is unfinished.
- **One change among several** ("commit files for 073 only"): `node <scripts>/work.mjs files 073` lists the files that are only its own with the exact command to stage them, the ones shared with other changes, and the unassigned ones. Use that command; never add a shared or unassigned file without asking. For shared files it can split, it also gives a `git apply --cached` command that stages only that change's lines: give both commands, and a commit command without `-a` or file names. A shared file it can't split → say why, and ask: commit both changes together, or the other one first. "Does it stand alone?" → `node <scripts>/work.mjs check 073` runs the project's checks on just those files (it can take a minute: run it when asked, or offer it in one line). Never suggest a stash, a worktree or a WIP commit to separate them.
- **Message for a PR or for several commits** ("message to merge the last 4 commits"): start from `node <scripts>/release.mjs message [range | N]`: its commits, migrations, new variables and production fixes.
- Never commit secrets, `.env*`, `.agent-kit/` or `.knowledge/local/`.

## 4. Commit — by git flow (session context)
- **read-only**: don't run git. Reply with the message and the exact command, e.g. `! git add <files> && git commit -m "<summary>" -m "<body>"`.
- **pr**: on a feature branch (the guard blocks commits on main): `git add <files>` then `git commit -m "<summary>" [-m "<body>"]`.
- **trunk**: same, on the main branch.
- Never `--no-verify`, never `--amend` a pushed commit. Add the trailers your session instructions require.

Report: the commit hash and summary, or the message and command the user must run.
