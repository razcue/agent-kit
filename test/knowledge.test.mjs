import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { test } from "node:test"
import { entryProblems, writtenEntryProblems } from "../plugin/scripts/knowledge.mjs"
import { SCRIPTS, project, put } from "./helpers/work-fixture.mjs"

const entry = (over) => ({ name: "a", file: "a.md", summary: "One line.", type: "rule", status: "active", ...over })

test("knowledge.R1.S1 what is wrong in an entry, with the valid type for common mistakes", () => {
  assert.deepEqual(entryProblems(entry()), { errors: [], warnings: [] })
  assert.match(entryProblems(entry({ type: "convention" })).errors[0], /"convention" → `rule`/)
  assert.doesNotMatch(entryProblems(entry({ type: "zzz" })).errors[0], /→/, "no guess for an unknown word")
  assert.equal(entryProblems(entry({ type: "", summary: "", status: "old", name: "b" })).errors.length, 4)
  assert.deepEqual(entryProblems(entry({ summary: "s".repeat(160) })).warnings, [])
  assert.match(entryProblems(entry({ summary: "s".repeat(161) })).warnings[0], /161 chars/)
})

test("knowledge.R1.S2 only existing entries of a project scope are checked", () => {
  const dir = project({})
  for (const f of ["docs/a.md", ".knowledge/env/a.md", ".knowledge/env/sub/a.md", ".knowledge/other/a.md", ".knowledge/a.md"]) put(dir, f, "no frontmatter\n")
  assert.equal(writtenEntryProblems(join(dir, ".knowledge/env/a.md"), dir).length, 2)
  for (const f of ["docs/a.md", ".knowledge/env/sub/a.md", ".knowledge/other/a.md", ".knowledge/a.md", ".knowledge/env/gone.md", "../x.md"]) assert.deepEqual(writtenEntryProblems(join(dir, f), dir), [], f)
})

test("session.R2.S2 knowledge check warns when the pinned entries take too much", () => {
  const dir = project()
  const run = () => spawnSync("node", [join(SCRIPTS, "knowledge.mjs"), "check"], { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } }).stdout
  const pin = (i) => put(dir, `.knowledge/business/e${i}.md`, `---\nname: e${i}\ntype: rule\nstatus: active\nsummary: ${"s".repeat(150)}\npin: true\n---\n`)
  for (let i = 0; i < 5; i++) pin(i)
  assert.doesNotMatch(run(), /pinned/)
  for (let i = 5; i < 40; i++) pin(i)
  assert.match(run(), /40 pinned entries take \d+ characters/)
})
