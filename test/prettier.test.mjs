import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { agentsBlock, usesPrettier, withPrettierIgnore } from "../cli/lib/init.mjs"

const CLI = fileURLToPath(new URL("../cli/index.mjs", import.meta.url))
const cli = (...args) => {
  const r = spawnSync("node", [CLI, ...args], { encoding: "utf8" })
  assert.equal(r.status, 0, `${args.join(" ")}\n${r.stdout}\n${r.stderr}`)
  return r.stdout
}
const project = (files) => {
  const dir = join(mkdtempSync(join(tmpdir(), "ak-prettier-")), "p")
  mkdirSync(dir, { recursive: true })
  for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text)
  return dir
}
const lines = (dir) => readFileSync(join(dir, ".prettierignore"), "utf8").split("\n")

test("withPrettierIgnore adds only what's missing and keeps the project's lines", () => {
  assert.equal(withPrettierIgnore("dist/\nagent-kit.json", ["agent-kit.json", "work/qa/"]), "dist/\nagent-kit.json\nwork/qa/\n")
  assert.equal(withPrettierIgnore("", ["agent-kit.json"]), "agent-kit.json\n")
  const complete = "a.md\r\nwork/qa/"
  assert.equal(withPrettierIgnore(complete, ["a.md", "work/qa/"]), complete, "nothing missing: untouched")
})

test("withPrettierIgnore skips paths inside a folder that is already ignored", () => {
  for (const parent of [".claude/", ".claude", "/.claude/", ".claude/**", ".claude/skills/"])
    assert.equal(withPrettierIgnore(`${parent}\n`, [".claude/skills/prod-fix/"]), `${parent}\n`, parent)
  assert.match(withPrettierIgnore("#.claude/\n.claude/skills/prod\n", [".claude/skills/prod-fix/"]), /prod-fix\/\n$/)
})

test("usesPrettier: a .prettierignore or the prettier dependency", () => {
  assert.equal(usesPrettier(project({})), false)
  assert.equal(usesPrettier(project({ ".prettierignore": "" })), true)
  assert.equal(usesPrettier(project({ "package.json": '{"devDependencies":{"prettier":"^3"}}' })), true)
  assert.equal(usesPrettier(project({ "package.json": '{"devDependencies":{"eslint":"^9"}}' })), false)
})

test("upgrade lists every installed kit skill in .prettierignore, once", () => {
  const dir = project({ "package.json": '{"name":"shop","dependencies":{"@supabase/supabase-js":"^2"}}', ".prettierignore": "dist/\n.claude/skills/prod-fix/" })
  cli("init", dir, "--yes", "--kind", "existing", "--name", "shop", "--git", "read-only", "--commits", "none", "--stack", "nuxt-supabase")
  cli("upgrade", dir, "--yes")
  const got = lines(dir)
  assert.equal(got[0], "dist/")
  for (const l of ["agent-kit.json", ".claude/skills/stack-nuxt-supabase/", ".claude/skills/prod-fix/", ".claude/skills/release-plan/", ".claude/skills/commit-free/", ".knowledge/**/index.md", "work/README.md", "work/BOARD.md", "scripts/README.md"])
    assert.equal(got.filter((x) => x === l).length, 1, l)
  assert.ok(!got.includes(".claude/skills/commit-conventional/"), "only installed skills")
})

test("a project without Prettier gets no .prettierignore", () => {
  const dir = project({ "package.json": '{"name":"shop"}' })
  cli("init", dir, "--yes", "--kind", "existing", "--name", "shop", "--git", "pr", "--commits", "none")
  assert.ok(!existsSync(join(dir, ".prettierignore")))
})

test("the AGENTS.md block keeps the blank line Prettier wants after its marker", () => {
  const block = agentsBlock({ technicalLevel: "technical", language: "en", methodology: "sdd", commitConvention: "none", gitFlow: "read-only", mainBranch: "main" })
  assert.match(block, /^<!-- agent-kit:start -->\n\n## /)
})
