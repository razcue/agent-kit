---
capability: resume
---

# Resume

## Purpose
How work survives the end of a session, a topic switch or a branch switch: parked items, per-branch checkpoints and the resume context at session start.

## Requirements

### resume.R1 — Park an item
When `work.mjs park <id>` runs, the CLI shall set the item's status to `parked` and store the current branch, today's date, the previous status and the `--note` text in its frontmatter.

#### resume.R1.S1 — Feature parked @simple
- Given `work/features/012-bots.md` with `status: in-progress`, on branch `dev`
- When `work.mjs park 012 --note "waiting for email OAuth"` runs
- Then its frontmatter has `status: parked`, `branch: dev`, `parked: <today>`, `parkedFrom: in-progress`, `note: waiting for email OAuth`

#### resume.R1.S2 — Change parked @one
- Given change `015-conciliacion` with `status: approved`
- When `work.mjs park 015` runs
- Then its proposal has `status: parked` and `parkedFrom: approved`, and the board shows it as parked

#### resume.R1.S3 — Unknown or finished item @exception
- Given no item `099`, and a feature `004` with `status: done`
- When `work.mjs park 099` or `work.mjs park 004` runs
- Then it exits 1 with "no active item 099" / "004 is done", and no file changes

### resume.R2 — Resume an item
When `work.mjs resume <id | words>` matches one parked item, the CLI shall restore its previous status, remove `parked` and `parkedFrom`, keep `note` and `branch`, and print the item's branch and next task.

#### resume.R2.S1 — Resumed by words @simple
- Given parked feature `012-bots` titled "Messaging bots", parked from `in-progress` on `dev`
- When `work.mjs resume bots` runs
- Then it is `in-progress` again and the output says "branch dev; next: test the SMS channel"

#### resume.R2.S2 — Several matches @many
- Given parked items `012-bots` and `014-bots-email`
- When `work.mjs resume bots` runs
- Then it exits 1, lists both ids, and changes nothing

#### resume.R2.S3 — Other branch @boundary
- Given parked item `015` on branch `fixes_asap`, and the current branch `dev`
- When `work.mjs resume 015` runs
- Then it resumes and warns "parked on fixes_asap; switch branch first (the user runs git)"

### resume.R3 — Parked list at session start
While parked items exist, the session context shall list them under **Parked**: the current branch's items first, then the others with their branch, at most 8, each with its next task and note.

#### resume.R3.S1 — Current branch first @many
- Given parked items on `dev` and `fixes_asap`, and the current branch `dev`
- When the session context is built
- Then the `dev` items come first and the `fixes_asap` item shows "(fixes_asap)"

#### resume.R3.S2 — None parked @zero
- Given no parked items
- When the session context is built
- Then there is no Parked list

#### resume.R3.S3 — More than eight @boundary
- Given 10 parked items
- When the session context is built
- Then 8 are listed, followed by "… 2 more: `agent-kit work status`"

### resume.R4 — Checkpoint per branch
When a turn ends, the Stop hook shall write the checkpoint to `.agent-kit/checkpoints/<branch>.json` as well as `.agent-kit/checkpoint.json`, and the session context shall resume from the current branch's checkpoint.

#### resume.R4.S1 — Hotfix doesn't overwrite dev @boundary
- Given a checkpoint saved on `dev`, then a turn ending on `fixes_asap`
- When a session starts back on `dev`
- Then the resume line describes the `dev` checkpoint

#### resume.R4.S2 — Branch with slashes @interface
- Given the branch `feat/bots-sms`
- When the checkpoint is written
- Then the file is `.agent-kit/checkpoints/feat__bots-sms.json`

#### resume.R4.S3 — No branch checkpoint yet @zero
- Given only `.agent-kit/checkpoint.json` from an older version
- When the session context is built
- Then it resumes from that file

### resume.R5 — Fresh-session nudge after compaction
When the session starts with `source: "compact"`, the session context shall add one line suggesting `/clear` because the work state is saved in `work/`, naming the active item when there is one.

#### resume.R5.S1 — After a compaction @simple
- Given an active feature `012-bots`
- When SessionStart runs with `source: "compact"`
- Then the context has one line suggesting `/clear` that names `012-bots`

#### resume.R5.S2 — Normal start @zero
- Given the same project
- When SessionStart runs with `source: "startup"`, or with no input
- Then there is no such line

#### resume.R5.S3 — Nothing active @boundary
- Given no active item
- When SessionStart runs with `source: "compact"`
- Then the line suggests `/clear` without naming an item

### resume.R6 — Skills park on a topic switch
When a request opens new work while another item is active and unrelated, the `feature` and `spec` skills shall park the active item with a note on where it stopped before starting, and say so in one line.

#### resume.R6.S1 — Written where the skills read it @interface
- Given the `feature` and `spec` skills
- When their text is read
- Then each says to run `work.mjs park <id> --note "…"` when new unrelated work starts while another item is active, and to tell the user in one line

#### resume.R6.S2 — Same topic is not parked @boundary
- Given the skills' text
- When it is read
- Then it says that a request continuing the active item (a fix inside it, its next task) does not park it
