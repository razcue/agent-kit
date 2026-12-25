import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { test } from "node:test"
import { CONTEXT_LIMIT, compactNudge, driftNotice, parkedSection, renderContext, resumeSection } from "../plugin/scripts/session-start.mjs"
import { parkWork } from "../plugin/scripts/work.mjs"
import { FEATURE, SCRIPTS, project, put } from "./helpers/work-fixture.mjs"

test("session-start: drift notice only when the plugin is newer; names the package and version, no launcher", () => {
  const notice = driftNotice("0.5.0", "0.7.0")
  assert.match(notice, /0\.7\.0 is newer than this project's setup \(0\.5\.0\).*`upgrade`.*@razcue\/agent-kit version 0\.7\.0/)
  assert.doesNotMatch(notice, /\bnpx\b/, "a hook script prints no package launcher")
  assert.equal(driftNotice("0.7.0", "0.7.0"), null)
  assert.equal(driftNotice("0.8.0", "0.7.0"), null)
  assert.equal(driftNotice(undefined, "0.7.0"), null)
})

test("resume.R3.S1 resume.R3.S2 resume.R3.S3 parked list: current branch first, none → nothing, at most 8", () => {
  const dir = project({})
  assert.deepEqual(parkedSection(dir, "dev"), [])
  for (let i = 1; i <= 10; i++) {
    const id = String(i).padStart(3, "0")
    put(dir, `work/features/${id}-item.md`, FEATURE("in-progress", `Item ${i}`))
    parkWork(dir, id, { branch: i === 1 ? "fixes_asap" : "dev", note: `note ${i}` })
  }
  const lines = parkedSection(dir, "dev")
  const items = lines.filter((l) => l.startsWith("- "))
  assert.equal(items.length, 8)
  assert.doesNotMatch(items[0], /fixes_asap/)
  assert.match(lines.join("\n"), /… 2 more: `agent-kit work status`/)
  const two = project({ "work/features/001-a.md": FEATURE("in-progress", "A"), "work/features/002-b.md": FEATURE("in-progress", "B") })
  parkWork(two, "001", { branch: "fixes_asap" })
  parkWork(two, "002", { branch: "dev", note: "half done" })
  const shown = parkedSection(two, "dev").filter((l) => l.startsWith("- "))
  assert.match(shown[0], /002-b.*next: test the SMS channel.*half done/)
  assert.match(shown[1], /001-a.*\(fixes_asap\)/)
})

test("resume.R4.S1 resume.R4.S3 the current branch's checkpoint wins; an old single checkpoint still works", () => {
  const dir = project({})
  const at = new Date().toISOString()
  put(dir, ".agent-kit/checkpoint.json", JSON.stringify({ at, branch: "fixes_asap", head: "bbb", changedCount: 1, changed: ["hot.ts"] }))
  assert.match(resumeSection(dir, Date.now(), "dev").join("\n"), /on `fixes_asap`/, "falls back to the single file")
  put(dir, ".agent-kit/checkpoints/dev.json", JSON.stringify({ at, branch: "dev", head: "aaa", changedCount: 3, changed: ["a.ts"] }))
  assert.match(resumeSection(dir, Date.now(), "dev").join("\n"), /on `dev` \(aaa\)/)
})

test("resume.R5.S1 resume.R5.S2 resume.R5.S3 /clear nudge only after a compaction", () => {
  const dir = project({ "work/features/012-bots.md": FEATURE("in-progress") })
  assert.match(compactNudge(dir, "compact") ?? "", /\/clear/)
  assert.match(compactNudge(dir, "compact") ?? "", /012-bots/)
  assert.equal(compactNudge(dir, "startup"), null)
  assert.equal(compactNudge(dir, undefined), null)
  const idle = project({})
  const line = compactNudge(idle, "compact") ?? ""
  assert.match(line, /\/clear/)
  assert.doesNotMatch(line, /feature|change /)
  const r = spawnSync("node", [join(SCRIPTS, "session-start.mjs")], { cwd: dir, input: JSON.stringify({ source: "compact", cwd: dir }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } })
  assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /\/clear/)
})

test("session.R1.S1 the context lists kept scripts and never the scratch ones", () => {
  const files = { "scripts/db/seed.mjs": "// @summary: Seeds\n// @usage: u\n" }
  for (let i = 0; i < 50; i++) files[`.agent-kit/scratch/t${i}.mjs`] = "x\n"
  const dir = project(files)
  const r = spawnSync("node", [join(SCRIPTS, "session-start.mjs")], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, input: "{}", encoding: "utf8" })
  const text = JSON.parse(r.stdout).hookSpecificOutput.additionalContext
  assert.match(text, /project\/seed — Seeds/)
  assert.doesNotMatch(text, /scratch\/t\d|5[01] scripts/)
})

const named = (key, n, len, pins = 0) => ({ key: `project/${key}`, origin: "project", items: Array.from({ length: n }, (_, i) => ({ name: `${key}-entry-${i}`, summary: "s".repeat(len), pin: i < pins })) })
const context = (groups) => renderContext({ head: ["h"], groups, scriptsHead: ["## Scripts"], scripts: [] })

test("session.R2.S1 a large scope shows its count and its pinned entries", () => {
  const text = context([named("business", 60, 150, 2), named("env", 11, 100)])
  assert.match(text, /### project\/business — 60 entries \(use find\); pinned:\n- business-entry-0 — s+\n- business-entry-1 — s+\n### project\/env — 11 entries \(use find\)\n/)
  assert.doesNotMatch(text, /business-entry-2|env-entry/)
})

test("session.R2.S2 pinned entries that don't fit are shown by name", () => {
  const text = context([named("business", 100, 150, 70), named("env", 10, 150)])
  assert.ok(text.length <= CONTEXT_LIMIT)
  assert.match(text, /### project\/env — 10 entries \(use find\)\n/, "small scopes give way first")
  assert.match(text, /project\/business — 100 entries \(use find\); pinned: business-entry-0, .*business-entry-69/)
  assert.ok(context([named("business", 900, 150, 900)]).length <= CONTEXT_LIMIT)
})

test("session.R2.S3 a small scope shows all its summaries", () => {
  const text = context([named("env", 10, 100)])
  for (let i = 0; i < 10; i++) assert.match(text, new RegExp(`- env-entry-${i} — s`))
})
