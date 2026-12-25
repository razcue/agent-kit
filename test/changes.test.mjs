import assert from "node:assert/strict"
import { mkdtempSync, utimesSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { collectChanges, fetchAgeDays } from "../plugin/scripts/changes.mjs"
import { git, project, put } from "./helpers/work-fixture.mjs"

const commit = (dir, rel, text = "x\n") => {
  put(dir, rel, text)
  git(dir, "add", "-A")
  git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", rel)
}
/** A project on `prod` cloned from a bare origin, mainBranch prod. */
const withOrigin = () => {
  const dir = project({ "agent-kit.json": JSON.stringify({ name: "p", mainBranch: "prod" }) }, "prod")
  commit(dir, "base.txt")
  const origin = join(mkdtempSync(join(tmpdir(), "ak-origin-")), "o.git")
  git(dir, "init", "-q", "--bare", origin)
  git(dir, "remote", "add", "origin", origin)
  git(dir, "push", "-q", "origin", "prod")
  git(dir, "fetch", "-q", "origin")
  return dir
}

test("preflight.R1.S1 a local main behind origin: the base is origin/<main>, with its date", () => {
  const dir = withOrigin()
  git(dir, "switch", "-q", "-c", "dev")
  commit(dir, "shipped.txt")
  git(dir, "push", "-q", "origin", "dev:prod") // merged on the remote; local prod stays behind
  commit(dir, "mine.txt")
  const { status, label } = collectChanges(dir)
  assert.deepEqual([...status.keys()], ["mine.txt"])
  assert.match(label, /^origin\/prod @ [0-9a-f]{8} \(\d{4}-\d\d-\d\d\)$/)
})

test("preflight.R1.S2 preflight.R1.S3 local main ahead of origin, or no origin: the base is the local branch", () => {
  const dir = withOrigin()
  commit(dir, "unpushed.txt")
  git(dir, "switch", "-q", "-c", "dev")
  commit(dir, "mine.txt")
  const r = collectChanges(dir)
  assert.deepEqual([...r.status.keys()], ["mine.txt"])
  assert.match(r.label, /^prod @ /)

  const alone = project({ "agent-kit.json": JSON.stringify({ name: "p", mainBranch: "dev" }) })
  assert.match(collectChanges(alone).label, /^dev @ /)
  assert.equal(fetchAgeDays(alone, "dev"), null)
})

test("preflight.R2.S1 the age of the last fetch", () => {
  const dir = withOrigin()
  assert.equal(fetchAgeDays(dir, "prod"), 0)
  const old = (Date.now() - 40 * 86_400_000) / 1000
  utimesSync(join(dir, ".git", "FETCH_HEAD"), old, old)
  assert.equal(fetchAgeDays(dir, "prod"), 40)
})
