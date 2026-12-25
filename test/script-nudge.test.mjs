import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { bashFiles, directRuns } from "../plugin/scripts/script-nudge.mjs"
import { SCRIPTS, git, project, put } from "./helpers/work-fixture.mjs"

const hook = (dir, input) => {
  const r = spawnSync("node", [join(SCRIPTS, "script-nudge.mjs")], { input: JSON.stringify({ cwd: dir, ...input }), encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : ""
}
const bash = (dir, command, bashEditDiff) => hook(dir, { tool_name: "Bash", tool_input: { command }, tool_response: { stdout: "", ...(bashEditDiff ? { bashEditDiff } : {}) } })
const write = (dir, rel) => hook(dir, { tool_name: "Write", tool_input: { file_path: join(dir, rel) } })
const ENTRY = (type, summary = "One line.") => `---\nname: a\ntype: ${type}\nstatus: active\nsummary: ${summary}\n---\n\nBody\n`

test("scripts.R3.S1 a script created through Bash gets the reminder", () => {
  const dir = project({ "check.py": "print(1)\n" })
  const file = join(dir, "check.py")
  assert.match(bash(dir, "cat > check.py", { changedFiles: [file], createdFiles: [file] }), /at the project root.*check\.py/)
  assert.match(bash(dir, "cat > check.py", { changedFiles: [file] }), /check\.py/, "Claude Code before 2.1.335: no createdFiles")
  assert.match(write(dir, "check.py"), /check\.py/)
})

test("scripts.R3.S2 no list, or a tracked file: silent", () => {
  const dir = project({ "server.mjs": "x\n" })
  assert.equal(bash(dir, "ls"), "")
  git(dir, "add", "server.mjs")
  assert.equal(bash(dir, "sed -i s/x/y/ server.mjs", { changedFiles: [join(dir, "server.mjs")] }), "")
  assert.deepEqual(bashFiles({ bashEditDiff: { changedFiles: "?" } }), [], "an unexpected shape is ignored")
})

test("scripts.R4.S1 scripts.R4.S2 direct runs are recorded and counted by usage; a mention is not a run", () => {
  const dir = project({ "scripts/db/seed.mjs": "// @summary: s\n// @usage: u\n" })
  assert.equal(bash(dir, "cat scripts/db/seed.mjs | head"), "")
  assert.equal(existsSync(join(dir, ".agent-kit/usage.jsonl")), false)
  bash(dir, `cd ${dir} && node scripts/db/seed.mjs --dry 2>&1 | tail -5`)
  assert.equal(JSON.parse(readFileSync(join(dir, ".agent-kit/usage.jsonl"), "utf8")).script, "scripts/db/seed.mjs")
  const out = spawnSync("node", [join(SCRIPTS, "usage.mjs")], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8" }).stdout
  assert.match(out, /- seed: 1 run\(s\)/)
  assert.match(out, /not run in this window\n- none/)
})

test("scripts.R4 which commands run a script directly", () => {
  const P = "/p"
  assert.deepEqual(directRuns("node scripts/a.mjs", P, P), ["scripts/a.mjs"])
  assert.deepEqual(directRuns("npx tsx scripts/a.ts x && bash /p/scripts/b.sh", P, P), ["scripts/a.ts", "scripts/b.sh"])
  assert.deepEqual(directRuns("PORT=1 timeout 20 node --test-only .agent-kit/scratch/c.mjs; ./scripts/d.sh", P, P), [".agent-kit/scratch/c.mjs", "scripts/d.sh"])
  for (const c of ["grep x scripts/a.mjs", "node lib/a.mjs", "git add scripts/a.mjs", "echo node scripts/a.mjs", "node /q/scripts/a.mjs", "node -e 'x' scripts/a.mjs"]) assert.deepEqual(directRuns(c, P, P), [], c)
})

test("knowledge.R1.S1 an invalid entry is reported when written, with a suggested type", () => {
  const dir = project({ ".knowledge/env/a.md": ENTRY("fact"), ".knowledge/ux/a.md": ENTRY("rule", "s".repeat(200)) })
  const msg = write(dir, ".knowledge/env/a.md")
  assert.match(msg, /\.knowledge\/env\/a\.md/)
  assert.match(msg, /concept, rule, decision, howto, reference.*"fact" → `concept`/)
  assert.match(hook(dir, { tool_name: "Edit", tool_input: { file_path: join(dir, ".knowledge/ux/a.md") } }), /200 chars/)
  assert.match(bash(dir, "x", { changedFiles: [join(dir, ".knowledge/env/a.md")] }), /fact/)
})

test("knowledge.R1.S2 valid entries, index and log files: silent", () => {
  const dir = project({ ".knowledge/env/a.md": ENTRY("rule"), ".knowledge/env/index.md": "# env\n", ".knowledge/log.md": "x\n" })
  for (const f of [".knowledge/env/a.md", ".knowledge/env/index.md", ".knowledge/log.md", ".knowledge/env/gone.md"]) assert.equal(write(dir, f), "", f)
})
