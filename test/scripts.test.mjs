import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { check, collectScripts, runnerFor, vitestCommand, writeIndex } from "../plugin/scripts/scripts.mjs"

test("plugin.R2.S2 the project's own tsx / vitest first, else an exactly pinned npx", () => {
  const dir = mkdtempSync(join(tmpdir(), "ak-bin-"))
  assert.deepEqual(runnerFor(".ts", dir), ["npx", "--yes", "tsx@4.23.15"])
  assert.deepEqual(vitestCommand(dir), ["npx", "--yes", "vitest@5.0.3"])
  mkdirSync(join(dir, "node_modules", ".bin"), { recursive: true })
  for (const b of ["tsx", "vitest"]) writeFileSync(join(dir, "node_modules", ".bin", b), "")
  assert.deepEqual(runnerFor(".ts", dir), [join(dir, "node_modules", ".bin", "tsx")])
  assert.deepEqual(vitestCommand(dir), [join(dir, "node_modules", ".bin", "vitest")])
  assert.deepEqual(runnerFor(".mjs", dir), ["node"])
})

const HEAD = (extra = "") => `-- @summary: s\n-- @usage: u\n${extra}`
const kit = (files) => {
  const dir = mkdtempSync(join(tmpdir(), "ak-reg-"))
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true })
    writeFileSync(join(dir, rel), text)
  }
  return dir
}

test("scripts.R1.S1 production fixes: named by their folder, one index row per fix", () => {
  const dir = kit({
    "scripts/prod/2026-11-17-a/1-detect.sql": HEAD("-- @name: 1-detect\n"),
    "scripts/prod/2026-11-17-a/4-verify.sql": HEAD(),
    "scripts/prod/2026-11-17-a/README.md": "# Production fix — a (2026-11-17)\n",
    "scripts/prod/2026-11-18-b/1-detect.sql": HEAD("-- @name: 1-detect\n"),
    "scripts/db/seed.sql": HEAD(),
  })
  assert.deepEqual(check(dir).errors, [])
  assert.ok(collectScripts(dir).some((s) => s.name === "2026-11-17-a/1-detect"))
  const index = readFileSync(writeIndex(dir), "utf8")
  assert.equal(index.match(/^\| \[/gm).length, 3)
  assert.match(index, /\[`2026-11-17-a`\]\(prod\/2026-11-17-a\/README\.md\) \| Production fix — a \(2026-11-17\) \| `1-detect` · `4-verify` \|/)
  assert.match(index, /\[`2026-11-18-b`\]\(prod\/2026-11-18-b\/1-detect\.sql\)/, "no README: link the first script")
  assert.deepEqual(check(dir).warnings, [], "the index is up to date")
})

test("scripts.R1.S2 the same name in two other folders is still an error", () => {
  const dir = kit({ "scripts/a/x.sql": HEAD(), "scripts/b/x.sql": HEAD() })
  assert.match(check(dir).errors.join("\n"), /name "x" also used by/)
})

test("scripts.R2.S1 scripts.R2.S2 @test from the script's folder or the project root; missing in both is an error", () => {
  const src = (t) => `// @summary: s\n// @usage: u\n// @test: ${t}\n`
  const dir = kit({ "scripts/maps/m.mjs": src("scripts/maps/other.test.mjs"), "scripts/maps/n.mjs": src("other.test.mjs"), "scripts/maps/other.test.mjs": "" })
  assert.deepEqual(check(dir).errors, [])
  const bad = kit({ "scripts/maps/m.mjs": src("nope.test.mjs") })
  assert.match(check(bad).errors.join("\n"), /@test file not found/)
})

test("scripts: PostgreSQL data folders are not searched", () => {
  const dir = kit({ ".agent-kit/scratch/db1/PG_VERSION": "17", ".agent-kit/scratch/db1/x.sql": "", ".agent-kit/scratch/y.sql": "" })
  assert.deepEqual(collectScripts(dir).filter((s) => s.origin === "scratch").map((s) => s.name), ["y"])
})
