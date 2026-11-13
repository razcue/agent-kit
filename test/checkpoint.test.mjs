import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { parseFrontmatter } from "../plugin/scripts/knowledge.mjs"
import { FEATURE, SCRIPTS, fm, git, project, put } from "./helpers/work-fixture.mjs"
import { checkpointName } from "../plugin/scripts/checkpoint.mjs"

test("resume.R4.S2 branch names with slashes become flat file names", () => {
  assert.equal(checkpointName("feat/bots-sms"), "feat__bots-sms.json")
  assert.equal(checkpointName(null), "HEAD.json")
  const dir = project({}, "feat/bots-sms")
  spawnSync("node", [join(SCRIPTS, "checkpoint.mjs")], { cwd: dir, input: "{}", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } })
  assert.ok(existsSync(join(dir, ".agent-kit/checkpoints/feat__bots-sms.json")))
  assert.ok(existsSync(join(dir, ".agent-kit/checkpoint.json")))
})
