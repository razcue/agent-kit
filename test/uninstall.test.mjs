import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const CLI = fileURLToPath(new URL("../cli/index.mjs", import.meta.url))
const cli = (...args) => {
  const r = spawnSync("node", [CLI, ...args], { encoding: "utf8" })
  assert.equal(r.status, 0, `${args.join(" ")}\n${r.stdout}\n${r.stderr}`)
  return r.stdout
}

test("commits.R1.S4 uninstall removes the project's commit skill, whichever convention", () => {
  for (const commits of ["conventional", "none"]) {
    const dir = join(mkdtempSync(join(tmpdir(), "ak-uninstall-")), "p")
    cli("init", dir, "--yes", "--kind", "blank", "--name", "gone", "--git", "pr", "--commits", commits)
    const skill = commits === "conventional" ? "commit-conventional" : "commit-free"
    assert.ok(existsSync(join(dir, ".claude/skills", skill)), `${skill} installed`)
    assert.match(cli("uninstall", dir, "--dry-run"), new RegExp(`\\.claude/skills/${skill} — delete`))
    cli("uninstall", dir)
    assert.ok(!existsSync(join(dir, ".claude/skills", skill)), `${skill} removed`)
  }
})
