import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { parseFrontmatter } from "../plugin/scripts/knowledge.mjs"

const ROOT = fileURLToPath(new URL("../", import.meta.url))
const CLI = join(ROOT, "cli/index.mjs")
const cli = (...args) => {
  const r = spawnSync("node", [CLI, ...args], { encoding: "utf8" })
  assert.equal(r.status, 0, `${args.join(" ")}\n${r.stdout}\n${r.stderr}`)
  return r.stdout
}
const tmp = () => join(mkdtempSync(join(tmpdir(), "ak-commits-")), "p")
const has = (dir, skill) => existsSync(join(dir, ".claude/skills", skill, "SKILL.md"))

test("commits.R1.S1 a conventional project gets commit-conventional only", () => {
  const dir = tmp()
  cli("init", dir, "--yes", "--kind", "blank", "--name", "conv", "--git", "pr", "--commits", "conventional")
  assert.ok(has(dir, "commit-conventional"))
  assert.ok(!existsSync(join(dir, ".claude/skills/commit-free")))
})

test("commits.R1.S2 a free-form project gets commit-free only", () => {
  const dir = tmp()
  cli("init", dir, "--yes", "--kind", "blank", "--name", "free", "--git", "pr", "--commits", "none")
  assert.ok(has(dir, "commit-free"))
  assert.ok(!existsSync(join(dir, ".claude/skills/commit-conventional")))
})

test("commits.R1.S3 a changed answer swaps the skill and backs up the edited one", () => {
  const dir = tmp()
  cli("init", dir, "--yes", "--kind", "blank", "--name", "swap", "--git", "pr", "--commits", "conventional")
  const skill = join(dir, ".claude/skills/commit-conventional/SKILL.md")
  writeFileSync(skill, `${readFileSync(skill, "utf8")}\n<!-- my edit -->\n`)
  cli("init", dir, "--yes", "--commits", "none")
  assert.ok(has(dir, "commit-free"))
  assert.ok(!existsSync(join(dir, ".claude/skills/commit-conventional")))
  const backups = join(dir, ".agent-kit/backups")
  const kept = readdirSync(backups).map((b) => join(backups, b, ".claude/skills/commit-conventional/SKILL.md")).filter(existsSync)
  assert.equal(kept.length, 1, "edited skill backed up")
  assert.match(readFileSync(kept[0], "utf8"), /my edit/)
})

test("commits.R1.S4 no commit skill in the plugin; both live in templates", () => {
  assert.ok(!existsSync(join(ROOT, "plugin/skills/commit")))
  for (const name of ["commit-conventional", "commit-free"]) {
    const { data } = parseFrontmatter(readFileSync(join(ROOT, "templates/skills", name, "SKILL.md"), "utf8"))
    assert.equal(data.name, name)
    assert.ok(data.description.length >= 80 && data.description.length <= 450, `${name} description length`)
  }
})
