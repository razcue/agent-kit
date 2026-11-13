import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { parseFrontmatter } from "../plugin/scripts/knowledge.mjs"
import { FEATURE, SCRIPTS, fm, git, project, put } from "./helpers/work-fixture.mjs"
import { parkWork, resumeWork } from "../plugin/scripts/work.mjs"

test("resume.R1.S1 a feature is parked with branch, date, previous status and note", () => {
  const dir = project({ "work/features/012-bots.md": FEATURE("in-progress") })
  parkWork(dir, "012", { note: "waiting for email OAuth", date: "2026-11-13" })
  const data = fm(dir, "work/features/012-bots.md")
  assert.deepEqual(
    { status: data.status, branch: data.branch, parked: data.parked, parkedFrom: data.parkedFrom, note: data.note },
    { status: "parked", branch: "dev", parked: "2026-11-13", parkedFrom: "in-progress", note: "waiting for email OAuth" },
  )
})

test("resume.R1.S2 a change is parked from approved and the board shows it", () => {
  const dir = project({ "work/changes/015-conciliacion/proposal.md": "---\nid: 015-conciliacion\nstatus: approved # draft | approved | in-progress | done | dropped\n---\n\n# Conciliación\n", "work/changes/015-conciliacion/tasks.md": "- [ ] T1 x\n" })
  const r = spawnSync("node", [join(SCRIPTS, "work.mjs"), "park", "015"], { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } })
  assert.equal(r.status, 0, r.stderr)
  const text = readFileSync(join(dir, "work/changes/015-conciliacion/proposal.md"), "utf8")
  assert.match(text, /^status: parked # draft \| approved/m, "status comment kept")
  assert.equal(parseFrontmatter(text).data.parkedFrom, "approved")
  assert.match(readFileSync(join(dir, "work/BOARD.md"), "utf8"), /015-conciliacion.*\| parked \|/)
})

test("resume.R1.S3 unknown or finished items are refused without changes", () => {
  const dir = project({ "work/features/004-done.md": FEATURE("done", "Old") })
  const before = readFileSync(join(dir, "work/features/004-done.md"), "utf8")
  assert.throws(() => parkWork(dir, "099"), /no active item 099/)
  assert.throws(() => parkWork(dir, "004"), /004-done is done/)
  assert.equal(readFileSync(join(dir, "work/features/004-done.md"), "utf8"), before)
})

test("resume.R2.S1 resumed by words: previous status back, branch and next task reported", () => {
  const dir = project({ "work/features/012-bots.md": FEATURE("in-progress") })
  parkWork(dir, "012", { note: "waiting for email OAuth" })
  const r = resumeWork(dir, "bots")
  const data = fm(dir, "work/features/012-bots.md")
  assert.equal(data.status, "in-progress")
  assert.equal(data.parked, undefined)
  assert.equal(data.parkedFrom, undefined)
  assert.equal(data.note, "waiting for email OAuth")
  assert.match(r.message, /branch dev; next: test the SMS channel/)
})

test("resume.R2.S2 several matches: listed, nothing changes", () => {
  const dir = project({ "work/features/012-bots.md": FEATURE("in-progress"), "work/features/014-bots-email.md": FEATURE("in-progress", "Bots email") })
  parkWork(dir, "012")
  parkWork(dir, "014")
  assert.throws(() => resumeWork(dir, "bots"), /012-bots.*014-bots-email/s)
  assert.equal(fm(dir, "work/features/012-bots.md").status, "parked")
})

test("resume.R2.S3 parked on another branch: resumed with a warning", () => {
  const dir = project({ "work/features/015-fix.md": FEATURE("in-progress", "Hotfix") }, "fixes_asap")
  parkWork(dir, "015")
  git(dir, "switch", "-q", "-c", "dev")
  const r = resumeWork(dir, "015")
  assert.equal(fm(dir, "work/features/015-fix.md").status, "in-progress")
  assert.match(r.warning, /parked on fixes_asap; switch branch first/)
})
