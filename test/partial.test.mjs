import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { startRecord } from "../plugin/scripts/files.mjs"
import { checkCommands, emptyTypecheck, linkModules, missing } from "../plugin/scripts/partial.mjs"
import { SCRIPTS, git, project, put } from "./helpers/work-fixture.mjs"

/** A check that fails when a relative import of any .mjs file isn't there. */
const CHECK = `import { existsSync, readFileSync, readdirSync } from "node:fs"
let bad = 0
for (const f of readdirSync(".").filter((f) => /^\\w+\\.mjs$/.test(f) && f !== "check.mjs"))
  for (const [, m] of readFileSync(f, "utf8").matchAll(/from "(\\.\\/[^"]+)"/g))
    if (!existsSync(m)) (bad = 1), console.log(f + "(1,1): error TS2307: Cannot find module '" + m + "'")
process.exit(bad)
`
const setup = (check, files = {}) => {
  const dir = project({ ".gitignore": ".agent-kit/\nnode_modules/\n", ".gitattributes": "check.mjs export-ignore\n", "check.mjs": CHECK, "base.mjs": "export const a = 1\n", "gone.mjs": "x\n", ...Object.fromEntries(["073-stock", "074-cash"].map((n) => [`work/changes/${n}/proposal.md`, `---\nid: ${n}\nstatus: in-progress\n---\n`])), ...files })
  put(dir, "agent-kit.json", JSON.stringify({ version: 1, name: "p", ...(check ? { check } : {}) }))
  git(dir, "add", "-A")
  execFileSync("git", ["-C", dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "c"], { env: { ...process.env, GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" } })
  startRecord(dir)
  for (const [s, n] of [["A", "073-stock"], ["B", "074-cash"]]) edit(dir, s, `work/changes/${n}/tasks.md`, "x\n")
  return dir
}
const edit = (dir, session, rel, text) => {
  put(dir, rel, text)
  spawnSync("node", [join(SCRIPTS, "script-nudge.mjs")], { input: JSON.stringify({ cwd: dir, session_id: session, tool_name: "Edit", tool_input: { file_path: join(dir, rel) } }) })
}
const check = (dir, tmp = mkdtempSync(join(tmpdir(), "ak-t-"))) => {
  const r = spawnSync("node", [join(SCRIPTS, "work.mjs"), "check", "073"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir, TMPDIR: tmp }, encoding: "utf8" })
  return { code: r.status, out: r.stdout + r.stderr, left: readdirSync(tmp) }
}

test("files.R6.S1 files.R4.S1 a change that stands alone passes, and nothing in the project changes", () => {
  const dir = setup(["node check.mjs", 'node -e "require(\'fs\').writeFileSync(\'made.txt\', \'x\')"'])
  edit(dir, "A", "mine.mjs", 'import { a } from "./base.mjs"\n')
  edit(dir, "B", "other.mjs", 'import { z } from "./nowhere.mjs"\n')
  const state = () => [readFileSync(join(dir, ".git/index")).toString("hex"), git(dir, "for-each-ref"), git(dir, "status", "--porcelain")]
  const before = state()
  const r = check(dir)
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /- mine\.mjs\n/)
  assert.match(r.out, /✓ node check\.mjs/)
  assert.match(r.out, /PASSED — 073-stock stands alone/)
  assert.deepEqual(state(), before)
  assert.equal(existsSync(join(dir, "made.txt")), false)
  assert.deepEqual(r.left, [], "the folder is removed")
})

test("files.R6.S2 a file of another change that is needed is named with its owner", () => {
  const dir = setup("node check.mjs")
  edit(dir, "A", "mine.mjs", 'import { b } from "./cash.mjs"\n')
  edit(dir, "B", "cash.mjs", "export const b = 1\n")
  const r = check(dir)
  assert.equal(r.code, 1)
  assert.match(r.out, /mine\.mjs\(1,1\): error TS2307/)
  assert.match(r.out, /probably needed:\n- cash\.mjs — 074-cash/)
  assert.deepEqual(r.left, [])
})

test("files.R6.S3 nothing to run says how to set it", () => {
  const dir = setup(null)
  edit(dir, "A", "mine.mjs", "x\n")
  const r = check(dir)
  assert.equal(r.code, 1)
  assert.match(r.out, /"check".*agent-kit\.json/)
})

test("files.R6.S4 out of memory, a missing command, or a typecheck of nothing is never a pass", () => {
  for (const [command, why] of [["echo 'FATAL ERROR: JavaScript heap out of memory'; exit 134", /ran out of memory/], ["no-such-command-xyz", /command not found/], ["kill -9 $$", /was stopped|out of memory/], ["tsc --noEmit", /looks at no files/]]) {
    const dir = setup([command, "node check.mjs"], { "tsconfig.json": '{ "files": [], "references": [{ "path": "./a.json" }] }' })
    edit(dir, "A", "mine.mjs", "x\n")
    const r = check(dir)
    assert.equal(r.code, 3, r.out)
    assert.match(r.out, why)
    assert.match(r.out, /NOT CHECKED/)
  }
})

test("files.R7.S1 files.R7.S2 a typecheck that looks at no files is recognised", () => {
  const dir = mkdtempSync(join(tmpdir(), "ak-ts-"))
  put(dir, "tsconfig.json", '{\n  // see https://nuxt.com\n  "files": [],\n  "references": [{ "path": "./.nuxt/tsconfig.app.json" },],\n}')
  assert.match(emptyTypecheck(dir, "vue-tsc --noEmit"), /Use `-b` \(`vue-tsc -b --noEmit`\)/)
  for (const ok of ["vue-tsc -b --noEmit", "nuxt typecheck", "vue-tsc -p .nuxt/tsconfig.app.json --noEmit", undefined]) assert.equal(emptyTypecheck(dir, ok), null, ok)
  put(dir, "tsconfig.json", '{ "include": ["src"] }')
  assert.equal(emptyTypecheck(dir, "tsc --noEmit"), null)
  put(dir, "agent-kit.json", "{}")
  put(dir, "package.json", '{ "scripts": { "typecheck": "tsc --noEmit" } }')
  assert.deepEqual(checkCommands(dir), [{ command: "npm run typecheck", empty: null }])
  put(dir, "agent-kit.json", '{ "check": ["a", "b"] }')
  assert.deepEqual(checkCommands(dir).map((c) => c.command), ["a", "b"])
})

test("files.R7.S1 preflight warns about it", () => {
  const dir = project({ "package.json": '{ "scripts": { "typecheck": "vue-tsc --noEmit" } }', "tsconfig.json": '{ "files": [], "references": [{ "path": "./a" }] }' })
  const run = () => spawnSync("node", [join(SCRIPTS, "preflight.mjs"), "dev"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8" }).stdout
  assert.match(run(), /typecheck in `package\.json` checks nothing.*`-b`/)
  put(dir, "package.json", '{ "scripts": { "typecheck": "vue-tsc -b --noEmit" } }')
  assert.doesNotMatch(run(), /checks nothing/)
})

test("node_modules: packages are linked, workspace packages point into the temporary folder, caches stay out", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ak-w-")))
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "ak-w-")))
  for (const f of ["node_modules/vue/index.js", "node_modules/@x/y/index.js", "node_modules/.cache/c", "packages/ui/index.ts"]) put(root, f, "x")
  symlinkSync("../packages/ui", join(root, "node_modules/ui"))
  put(dir, "packages/ui/index.ts", "partial")
  linkModules(join(root, "node_modules"), join(dir, "node_modules"), root, dir)
  assert.equal(realpathSync(join(dir, "node_modules/vue")), join(root, "node_modules/vue"))
  assert.equal(realpathSync(join(dir, "node_modules/@x/y")), join(root, "node_modules/@x/y"))
  assert.equal(readFileSync(join(dir, "node_modules/ui/index.ts"), "utf8"), "partial")
  assert.equal(existsSync(join(dir, "node_modules/.cache")), false)
  assert.ok(!lstatSync(join(dir, "node_modules")).isSymbolicLink())
})

test("missing: aliases, index files and auto-imported names", () => {
  const left = ["server/utils/scope.ts", "app/stock/index.ts", "app/composables/useCash.ts", "app/other.ts"].map((file) => ({ file }))
  const read = (f) => (f.includes("useCash") ? "export function useCash() {}" : "")
  const found = (t) => missing(t, left, read).map((x) => x.file)
  assert.deepEqual(found("Cannot find module '~~/server/utils/scope' or"), ["server/utils/scope.ts"])
  assert.deepEqual(found(`Module '"../../server/utils/scope"' has no exported member 'x'`), ["server/utils/scope.ts"])
  assert.deepEqual(found("Cannot find module '@/stock'"), ["app/stock/index.ts"])
  assert.deepEqual(found("Cannot find name 'useCash'. Did you"), ["app/composables/useCash.ts"])
  assert.deepEqual(found("Type 'string' is not assignable to type 'number'"), [])
})
