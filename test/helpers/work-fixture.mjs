// Shared fixture for the parked-work tests (work.test, checkpoint.test, session-start.test).
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseFrontmatter } from "../../plugin/scripts/knowledge.mjs"

export const SCRIPTS = fileURLToPath(new URL("../../plugin/scripts/", import.meta.url))
export const put = (dir, rel, text) => {
  mkdirSync(join(dir, rel, ".."), { recursive: true })
  writeFileSync(join(dir, rel), text)
}
export const fm = (dir, rel) => parseFrontmatter(readFileSync(join(dir, rel), "utf8")).data
export const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
export const FEATURE = (status, title = "Messaging bots", next = "test the SMS channel") =>
  `---\nstatus: ${status} # in-progress | done\n---\n# ${title}\n- [x] link the bot\n- [ ] ${next}\n`

/** A git project on \`branch\` with agent-kit.json and the given work files. */
export function project(files = {}, branch = "dev") {
  const dir = mkdtempSync(join(tmpdir(), "ak-resume-"))
  put(dir, "agent-kit.json", JSON.stringify({ version: 1, name: "p", gitFlow: "read-only" }))
  for (const [rel, text] of Object.entries(files)) put(dir, rel, text)
  git(dir, "init", "-q", "-b", branch)
  git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "init")
  assert.ok(dir)
  return dir
}
