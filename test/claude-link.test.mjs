import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const CLI = fileURLToPath(new URL("../cli/index.mjs", import.meta.url))
const run = (...args) => spawnSync("node", [CLI, ...args], { encoding: "utf8" })
const init = (dir) => {
  const r = run("init", dir, "--yes", "--kind", "existing", "--name", "shop", "--git", "read-only", "--commits", "none")
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
  return r.stdout
}
const project = () => {
  const dir = join(mkdtempSync(join(tmpdir(), "ak-link-")), "p")
  mkdirSync(dir)
  return dir
}
const read = (dir, f) => readFileSync(join(dir, f), "utf8")
const isLink = (dir, f) => lstatSync(join(dir, f)).isSymbolicLink()
const imports = (text) => text.split("\n").filter((l) => l.trim() === "@AGENTS.md").length
const wellFormed = (dir) => {
  assert.equal(isLink(dir, "CLAUDE.md"), false, "CLAUDE.md is a real file")
  assert.equal(isLink(dir, "AGENTS.md"), false, "AGENTS.md is a real file")
  assert.equal(read(dir, "CLAUDE.md"), "@AGENTS.md\n")
  assert.equal(imports(read(dir, "AGENTS.md")), 0, "AGENTS.md doesn't import itself")
  assert.match(read(dir, "AGENTS.md"), /agent-kit:start/)
}

test("setup.R4.S1 a CLAUDE.md that links to AGENTS.md becomes a file that imports it", () => {
  const dir = project()
  writeFileSync(join(dir, "AGENTS.md"), "# Shop\n\nMy rules.\n")
  symlinkSync("AGENTS.md", join(dir, "CLAUDE.md"))
  assert.match(init(dir), /CLAUDE\.md.*link/)
  wellFormed(dir)
  assert.match(read(dir, "AGENTS.md"), /^# Shop\n\nMy rules\.\n/)
  const agents = read(dir, "AGENTS.md")
  init(dir)
  assert.equal(read(dir, "AGENTS.md"), agents, "a second run changes nothing")
  wellFormed(dir)
})

test("setup.R4.S2 an AGENTS.md that links to CLAUDE.md keeps its rules, in AGENTS.md", () => {
  const dir = project()
  writeFileSync(join(dir, "CLAUDE.md"), "# Shop\n\nMy rules.\n")
  symlinkSync("CLAUDE.md", join(dir, "AGENTS.md"))
  init(dir)
  wellFormed(dir)
  assert.match(read(dir, "AGENTS.md"), /My rules\./)
  const [backup] = readdirSync(join(dir, ".agent-kit", "backups"))
  assert.match(read(dir, join(".agent-kit", "backups", backup, "CLAUDE.md")), /My rules\./)
})

test("setup.R4.S3 the import that 0.18.1 wrote through the link is removed", () => {
  const dir = project()
  writeFileSync(join(dir, "AGENTS.md"), "# Shop\n\nMy rules.\n")
  init(dir)
  const good = read(dir, "AGENTS.md")
  rmSync(join(dir, "CLAUDE.md"))
  symlinkSync("AGENTS.md", join(dir, "CLAUDE.md"))
  writeFileSync(join(dir, "AGENTS.md"), `${good}\n@AGENTS.md\n`)
  assert.match(run("doctor", dir).stdout, /✗.*CLAUDE\.md/, "doctor reports it")
  init(dir)
  wellFormed(dir)
  assert.equal(read(dir, "AGENTS.md"), good)
  assert.match(run("doctor", dir).stdout, /✓.*CLAUDE\.md/)
})

test("setup.R4.S4 a link to an AGENTS.md that doesn't exist yet isn't written through", () => {
  const dir = project()
  symlinkSync("AGENTS.md", join(dir, "CLAUDE.md"))
  init(dir)
  wellFormed(dir)
})
