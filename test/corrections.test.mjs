import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { test } from "node:test"
import { correctionsIn, groupCorrections, transcriptsDir, typedPrompts } from "../plugin/scripts/corrections.mjs"
import { FEATURE, SCRIPTS, git, project, put } from "./helpers/work-fixture.mjs"

const NOW = Date.now()
const user = (content, extra = {}) => JSON.stringify({ type: "user", timestamp: new Date(NOW - 1000 - Math.floor(Math.random() * 1e6)).toISOString(), origin: { kind: "human" }, message: { role: "user", content }, ...extra })
/** Runs in \`dir\` with its transcripts under a temporary Claude config. */
const setup = (sessions, dir = project({ ".gitignore": ".agent-kit/\n" }), home = mkdtempSync(join(tmpdir(), "ak-claude-"))) => {
  sessions.forEach((lines, i) => put(join(transcriptsDir(dir, home), ".."), `${basename(transcriptsDir(dir, home))}/s${i}.jsonl`, `${lines.join("\n")}\n`))
  return { dir, home }
}
const run = ({ dir, home }, script = "corrections.mjs") => {
  const r = spawnSync("node", [join(SCRIPTS, script)], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_CONFIG_DIR: home }, input: "{}", encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout
}

test("corrections.R1.S1 the same correction in 3 sessions is one group", () => {
  const out = run(setup([[user('remove the text "Only active clients are listed."')], [user("fine. Also - remove that text «Prices come from the list».")], [user([{ type: "text", text: "remove the text 'below' “Choose a month”" }]), user("add a filter by month")]]))
  assert.match(out, /## 3× in 3 sessions/)
  assert.equal(out.match(/^## /gm).length, 1)
})

test("corrections.R1.S2 said in a single session isn't repeated", () => {
  const out = run(setup([[user("do not use chips in the tables"), user("do not use chips in these tables")], [user("never cache prices")]]))
  assert.match(out, /None said in more than one session/)
})

test("corrections.R1.S3 only what the user typed", () => {
  const text = "don't use chips in tables"
  const lines = [
    user(text, { origin: { kind: "auto-continuation" } }), user(text, { isMeta: true }), user(text, { isCompactSummary: true }), user(text, { toolUseResult: { stdout: text } }),
    user([{ type: "tool_result", content: text }]), user(`<task-notification>${text}</task-notification>`), user(`see <pasted_content id="1">${text}</pasted_content id="1">`),
    user(text, { origin: undefined, rowSource: "harness" }), "not json",
  ]
  assert.deepEqual(typedPrompts(lines.join("\n")).flatMap((p) => correctionsIn(p.text)), [])
  assert.equal(typedPrompts(user(text, { origin: undefined })).length, 1, "transcripts from before `origin`")
})

test("corrections.R1.S4 no transcripts, or no corrections", () => {
  assert.match(run(setup([])), /No transcripts of this project/)
  assert.match(run(setup([[user("add a page")]])), /None said/)
  assert.deepEqual(groupCorrections([]), [])
})

test("corrections.R2.S1 only this project's transcripts; no tracked file changes", () => {
  const a = setup([[user("do not use chips in the tables")]])
  setup([[user("do not use chips in the tables")], [user("do not use chips in the tables")]], project(), a.home)
  const before = git(a.dir, "status", "--porcelain")
  assert.match(run(a), /1 session\(s\)[\s\S]*None said/)
  assert.equal(git(a.dir, "status", "--porcelain"), before)
})

test("corrections.R3.S1 a retro is suggested once, at the tenth closed item", () => {
  const files = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`work/features/00${i + 1}-x.md`, FEATURE("done")]))
  const p = setup([], project(files))
  const start = () => /since the last retro/.test(run(p, "session-start.mjs"))
  assert.equal(start(), false)
  put(p.dir, "work/features/010-x.md", FEATURE("done"))
  assert.deepEqual([start(), start()], [true, false])
  run(p) // the retro
  for (let i = 11; i < 20; i++) put(p.dir, `work/features/0${i}-x.md`, FEATURE("done"))
  assert.equal(start(), false)
  put(p.dir, "work/features/020-x.md", FEATURE("done"))
  assert.equal(start(), true)
})
