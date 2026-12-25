#!/usr/bin/env node
// @name: split
// @summary: Proves that staging a patch commits one change's lines of a shared file and leaves the working file alone.
// @usage: node scripts/e2e/split.mjs [--keep]
// @tags: [e2e, git, release]
// It works only in a new folder under the system temp folder (git init, add, commit there) and deletes it at the end.
import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { buildPatch } from "../../plugin/scripts/split.mjs"

const body = (n, eol = "\n") => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join(eol)
/** base = last commit, both = working file (067 + 073), own = base + 073 only. */
const CASES = [
  { name: "two places", file: "a.ts", base: `${body(30)}\n` },
  { name: "two lines apart", file: "near.ts", base: `${body(30)}\n`, top: "line 14", bottom: "line 16" },
  { name: "spaces and brackets", file: "app/my pages/[id].vue", base: `${body(30)}\n` },
  { name: "accents in the path", file: "docs/año.md", base: `${body(30)}\n` },
  { name: "no final line break", file: "end.ts", base: body(30), bottom: "line 30" },
  { name: "Windows line ends", file: "crlf.ts", base: `${body(30, "\r\n")}\r\n` },
].map((c) => {
  const swap = (text, from, to) => text.replace(new RegExp(`${from}(?=\\r?\\n|$)`), to)
  const own = swap(c.base, c.bottom ?? "line 28", "changed by 073")
  return { ...c, own, both: swap(own, c.top ?? "line 2", "changed by 067") }
})

function main() {
  const dir = mkdtempSync(join(tmpdir(), "ak-split-"))
  // No user or system settings, hooks or signing: only this folder.
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete env[k]
  const run = (...args) => spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { env })
  const git = (...args) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { env })
  const read = (f) => readFileSync(join(dir, f))
  const put = (f, text) => (mkdirSync(dirname(join(dir, f)), { recursive: true }), writeFileSync(join(dir, f), text))
  let failed = 0
  const check = (name, ok, detail = "") => {
    if (!ok) failed++
    console.log(`${ok ? "✓" : "✗"} ${name}${ok || !detail ? "" : `\n  ${detail}`}`)
  }
  try {
    git("init", "-q", "-b", "main")
    for (const c of CASES) put(c.file, c.base)
    put("other.ts", "other\n")
    git("add", "-A")
    git("commit", "-q", "-m", "base")
    for (const c of CASES) put(c.file, c.both)
    put("other.ts", "other, changed by 067\n")

    const patch = join(dir, ".git", "073.patch")
    writeFileSync(patch, CASES.map((c) => buildPatch(c.file, c.base, c.own)).join(""), "latin1")
    const applied = run("apply", "--cached", patch)
    check("git accepts the patch", applied.status === 0, String(applied.stderr))
    for (const c of CASES) {
      check(`${c.name}: staged = last commit + 073`, run("show", `:${c.file}`).stdout.equals(Buffer.from(c.own)))
      check(`${c.name}: working file unchanged`, read(c.file).equals(Buffer.from(c.both)))
    }
    git("commit", "-q", "-m", "073")
    const names = String(git("-c", "core.quotepath=off", "show", "--format=", "--name-only", "-z", "HEAD")).split("\0").filter(Boolean).sort()
    check("the commit has only 073's files", JSON.stringify(names) === JSON.stringify(CASES.map((c) => c.file).sort()), names.join(", "))
    check("067 is still uncommitted", String(git("diff", "-U0", "--", "a.ts")).match(/^[+-](?![+-])/gm)?.length === 2 && String(git("diff", "--", "other.ts")) !== "")
    const again = run("apply", "--cached", patch)
    check("an outdated patch is refused", again.status !== 0)
    check("and nothing is staged by it", run("diff", "--cached", "--quiet").status === 0)

    // The whole way: edits seen by the hook, the command `work files` prints, a commit, and what is left.
    const web = join(dir, "apps/web")
    const script = (name, args, input) => spawnSync("node", [fileURLToPath(new URL(`../../plugin/scripts/${name}`, import.meta.url)), ...args], { cwd: web, env: { ...env, CLAUDE_PROJECT_DIR: web }, input, encoding: "utf8" })
    const edit = (session, file, hunk, text) => {
      put(`apps/web/${file}`, text)
      const file_path = join(web, file)
      script("script-nudge.mjs", [], JSON.stringify({ cwd: web, session_id: session, tool_name: "Edit", tool_input: { file_path }, tool_response: hunk ? { structuredPatch: [hunk] } : { type: "create" } }))
    }
    const base = `${body(30)}\n`
    put(".gitignore", ".agent-kit/\n")
    put("apps/web/agent-kit.json", "{}")
    put("apps/web/my help/[id].ts", base)
    for (const n of ["067-old", "073-stock"]) put(`apps/web/work/changes/${n}/proposal.md`, "---\nstatus: draft\n---\n")
    git("add", "-A")
    git("commit", "-q", "-m", "app")
    // An edit in the commit's own second counts as committed.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100)
    let text = base
    for (const [session, n, line] of [["O", "067-old", 2], ["A", "073-stock", 28]]) {
      edit(session, `work/changes/${n}/tasks.md`, null, "x\n")
      text = text.replace(`line ${line}\n`, `from ${n}\n`)
      edit(session, "my help/[id].ts", { oldStart: line, oldLines: 1, newStart: line, newLines: 1, lines: [`-line ${line}`, `+from ${n}`] }, text)
    }
    const command = script("work.mjs", ["files", "073"]).stdout.match(/^git apply --cached .*$/m)?.[0]
    check("`work files 073` prints a command for the shared file", Boolean(command))
    const staged = spawnSync("sh", ["-c", command ?? "false"], { cwd: web, env, encoding: "utf8" })
    check("it runs from the project folder", staged.status === 0, staged.stderr)
    const inHead = "apps/web/my help/[id].ts"
    check("staged = last commit + 073", String(run("show", `:${inHead}`).stdout) === base.replace("line 28\n", "from 073-stock\n"))
    git("commit", "-q", "-m", "073")
    check("the working file still has both", String(read(inHead)) === text)
    check("after the commit the file belongs only to 067", /# Only 067-old: 2 file\(s\)\n- my help\/\[id\]\.ts\n/.test(script("work.mjs", ["files", "067"]).stdout))
  } finally {
    if (process.argv.includes("--keep")) console.log(`kept: ${dir}`)
    else rmSync(dir, { recursive: true, force: true })
  }
  console.log(failed ? `FAIL — ${failed} check(s)` : "PASS — a shared file can be committed by lines")
  process.exitCode = failed ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
