import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { gitCalls, verdict } from "../plugin/scripts/git-guard.mjs"

const PROT = ["main", "master"]
const v = (cmd, flow) => gitCalls(cmd, "/tmp").map((c) => verdict(c, flow, PROT)).find(Boolean) ?? null

test("plugin.R4.S2 git-guard has no download command in its source and still lets git fetch through", () => {
  const src = readFileSync(new URL("../plugin/scripts/git-guard.mjs", import.meta.url), "utf8")
  assert.doesNotMatch(src, /\b(fetch|pull|clone|curl|wget)\b/)
  assert.equal(v("git fetch origin", "read-only"), null)
  assert.equal(v("git fetch --all", "pr"), null)
  assert.match(v("git pull", "read-only") ?? "", /read-only/, "still blocked in a read-only project")
  assert.match(v("git clone x y", "read-only") ?? "", /read-only/)
})

test("guardrails.R1.S1 commands that only read pass in a read-only project", () => {
  for (const cmd of ["git cherry", "git cherry -v prod dev", "git archive HEAD -o /tmp/a.tar", "git apply --check x.patch", "git apply --stat x.patch", "git config user.name", "git config --global user.name", "git mv --help", "git commit -h"])
    assert.equal(v(cmd, "read-only"), null, cmd)
})

test("guardrails.R1.S2 the writing forms stay blocked", () => {
  for (const cmd of ["git apply x.patch", "git apply --check --apply x.patch", "git config user.name Ana", "git config --unset user.name", "git config --global --edit", 'git commit -m "--help"', "git commit -a -h", "git cherry-pick abc"])
    assert.match(v(cmd, "read-only") ?? "", /read-only/, cmd)
})

test("guardrails.R2.S1 guardrails.R2.S2 git init only inside scratch or the temp folder", () => {
  const scratch = ["/p/.agent-kit/scratch", "/tmp"]
  const run = (cmd) => gitCalls(cmd, "/p").map((c) => verdict(c, "read-only", PROT, () => "dev", { scratch })).find(Boolean) ?? null
  for (const cmd of ["git init -q .agent-kit/scratch/r", "git init -b main /tmp/r", "cd .agent-kit/scratch/r && git init", "git -C /tmp/r init"]) assert.equal(run(cmd), null, cmd)
  for (const cmd of ["git init", "git init ../other", 'git init "$DIR"', "cd /tmp/$X && git init", "git init /tmp/../p", "git init --separate-git-dir=/p/.git /tmp/r", "git init /tmp-other/r"])
    assert.match(run(cmd) ?? "", /read-only/, cmd)
})
