import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { recordEdits, startRecord } from "../plugin/scripts/files.mjs"
import { changesRule, testBlocks, testWaiver } from "../plugin/scripts/test-gate.mjs"
import { installFakePGlite } from "./helpers/fake-pglite.mjs"
import { SCRIPTS, git, project, put } from "./helpers/work-fixture.mjs"

const scenario = (id, then, title = "A sale @one") => `#### ${id} — ${title}\n- Given 10 units\n- When 5 are sold\n- Then ${then}\n`
const spec = (cap, ...scenarios) => `---\ncapability: ${cap}\n---\n\n# ${cap}\n\n## Requirements\n\n### ${cap}.R1 — Rule\nThe system shall work.\n\n${scenarios.join("\n")}`
const SPEC = "work/specs/stock/spec.md"
const LAB = "tests/db/stock.lab.mjs"
const check = (id, value) => `  await check("${id} a sale", async () => {\n    equal(await val("x"), ${value})\n  })\n`
const lab = (...checks) => `export default async ({ check, equal, val, db }) => {\n${checks.join("\n")}\n}\n`
const commit = (dir) => (git(dir, "add", "-A"), git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "c"))
/** A committed project; `spy` lab tests count their runs in runs.txt. */
const setup = (files = {}, { pglite = true } = {}) => {
  const dir = project({ ".gitignore": ".agent-kit/\nnode_modules/\nruns.txt\n", "agent-kit.json": JSON.stringify({ version: 1, name: "p", gitFlow: "read-only", mainBranch: "dev", db: { migrationsDir: "migrations" } }), "migrations/01_a.sql": "CREATE TABLE a (id int);\n", ...files })
  if (pglite) installFakePGlite(dir)
  commit(dir)
  return dir
}
const run = (dir, ...args) => {
  const r = spawnSync("node", [join(SCRIPTS, "preflight.mjs"), ...args], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8", timeout: 60_000 })
  const violations = r.stdout.split("## Violations (must fix)")[1]?.split("\n## ")[0].trim() ?? ""
  const warnings = r.stdout.split("## Warnings")[1] ?? ""
  return { code: r.status, out: r.stdout + r.stderr, violations, warnings }
}
const SPY = `import { appendFileSync } from "node:fs"
export default async ({ check, q }) => {
  appendFileSync("runs.txt", "x")
  await check("stock.R1.S1 table b isn't there", async () => { if ((await q(""))[0].tables.includes("b")) throw new Error("b is there") })
}
`
const runs = (dir) => (existsSync(join(dir, "runs.txt")) ? readFileSync(join(dir, "runs.txt"), "utf8").length : 0)
const FN = "CREATE OR REPLACE FUNCTION public.sell(n int) RETURNS void AS $$ BEGIN END $$ LANGUAGE plpgsql;\n"

// ── R5: the lab runs ──────────────────────────────────────────────────────
test("preflight.R5.S1 preflight.R5.S3 a failing check blocks and is named; a passing suite isn't run twice", () => {
  const dir = setup({ [LAB]: SPY })
  put(dir, "migrations/02_c.sql", "CREATE TABLE c (id int);\n")
  const ok = run(dir)
  assert.equal(ok.code, 0, ok.out)
  assert.match(ok.out, /1 of 1 database check\(s\) passed/)
  assert.equal(runs(dir), 1)
  assert.match(run(dir).out, /already passed/)
  assert.equal(runs(dir), 1, "nothing changed: not run again")
  put(dir, "migrations/03_b.sql", "CREATE TABLE b (id int);\n")
  for (const n of [2, 3]) {
    const bad = run(dir)
    assert.equal(bad.code, 1)
    assert.match(bad.violations, /tests\/db\/stock\.lab\.mjs.*stock\.R1\.S1 table b isn't there.*b is there/)
    assert.equal(runs(dir), n, "a failure is run again")
  }
})

test("preflight.R5.S3 a changed lab file or shared data runs it again; a partial run doesn't count as a pass", () => {
  const dir = setup({ [LAB]: SPY, "tests/db/mundo.mjs": "export const a = 1\n", "tests/db/other.lab.mjs": lab(check("x", 1)).replace("equal(await val(\"x\"), 1)", "") })
  put(dir, "tests/db/mundo.mjs", "export const a = 2\n")
  spawnSync("node", [join(SCRIPTS, "db-lab.mjs"), "test", "stock"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } })
  assert.equal(runs(dir), 1)
  assert.equal(run(dir).code, 0)
  assert.equal(runs(dir), 2)
  put(dir, "tests/db/mundo.mjs", "export const a = 3\n")
  run(dir)
  assert.equal(runs(dir), 3)
  put(dir, "tests/db/mundo.mjs", "export const a = 4\n")
  spawnSync("node", [join(SCRIPTS, "db-lab.mjs"), "test"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } })
  assert.match(run(dir).out, /already passed/, "a whole run by hand counts")
  assert.equal(runs(dir), 4)
})

test("preflight.R5.S2 changes outside the database don't run it", () => {
  const dir = setup({ [LAB]: SPY })
  put(dir, "app/page.vue", "<template />\n")
  assert.equal(run(dir).code, 0)
  assert.equal(runs(dir), 0)
})

test("preflight.R5.S4 --no-lab leaves it out and says so", () => {
  const dir = setup({ [LAB]: SPY })
  put(dir, "migrations/02_c.sql", "CREATE TABLE c (id int);\n")
  const r = run(dir, "--no-lab")
  assert.equal(r.code, 0, r.out)
  assert.match(r.warnings, /database tests were not run/)
  assert.equal(runs(dir), 0)
})

test("preflight.R5.S5 a lab that can't start is a violation with the reason", () => {
  const dir = setup({ [LAB]: SPY }, { pglite: false })
  put(dir, "migrations/02_c.sql", "CREATE TABLE c (id int);\n")
  const r = run(dir)
  assert.equal(r.code, 1)
  assert.match(r.violations, /database tests could not run.*pglite/i)
  installFakePGlite(dir)
  put(dir, "migrations/02_c.sql", "BOOM\n")
  assert.match(run(dir).violations, /could not run.*02_c\.sql:1: boom/)
})

// ── R6: a changed scenario changes its test ───────────────────────────────
const TWO = { [SPEC]: spec("stock", scenario("stock.R1.S1", "5 are left"), scenario("stock.R1.S2", "none is left")), [LAB]: lab(check("stock.R1.S1", 5), check("stock.R1.S2", 0)) }
const changed = (then = "10 are left") => spec("stock", scenario("stock.R1.S1", then), scenario("stock.R1.S2", "none is left"))

test("preflight.R6.S1 preflight.R6.S2 preflight.R6.S3 the test that names a changed scenario has to change, not another one", () => {
  const dir = setup(TWO)
  put(dir, SPEC, changed())
  const same = run(dir, "--no-lab")
  assert.equal(same.code, 1)
  assert.match(same.violations, /stock\.R1\.S1.*tests\/db\/stock\.lab\.mjs/)
  assert.doesNotMatch(same.violations, /stock\.R1\.S2/)
  put(dir, LAB, lab(check("stock.R1.S1", 5), check("stock.R1.S2", 1)))
  assert.match(run(dir, "--no-lab").violations, /stock\.R1\.S1/, "another test of the file")
  put(dir, "tests/db/moved.lab.mjs", lab(check("stock.R1.S1", 5)))
  put(dir, LAB, lab(check("stock.R1.S2", 0)))
  assert.match(run(dir, "--no-lab").violations, /stock\.R1\.S1.*moved/, "moved to a new file, the same test")
  put(dir, LAB, lab(check("stock.R1.S1", 10), check("stock.R1.S2", 0)))
  rmSync(join(dir, "tests/db/moved.lab.mjs"))
  assert.equal(run(dir, "--no-lab").code, 0)
})

test("preflight.R6.S1 a unit test counts too", () => {
  const dir = setup({ [SPEC]: TWO[SPEC], "src/stock.test.ts": 'it("stock.R1.S1 sells", () => {\n  expect(1).toBe(1)\n})\n' })
  put(dir, SPEC, changed())
  assert.match(run(dir).violations, /stock\.R1\.S1.*src\/stock\.test\.ts/)
})

test("preflight.R6.S4 a new title, tag or line breaks aren't a change", () => {
  const dir = setup(TWO)
  put(dir, SPEC, spec("stock", scenario("stock.R1.S1", "5 are\n  left", "Another title @many"), scenario("stock.R1.S2", "none is left")))
  assert.equal(run(dir, "--no-lab").violations, "- none")
})

test("preflight.R6.S5 a ✅ row added now answers it; an old one doesn't", () => {
  const row = "| stock.R1.S1 | wording only, the test still proves it | ✅ |\n"
  for (const file of ["work/features/003-x.md", "work/changes/004-y/tasks.md"]) {
    const dir = setup({ ...TWO, [file]: "x\n" })
    put(dir, SPEC, changed())
    put(dir, file, `x\n${row}`)
    assert.equal(run(dir, "--no-lab").violations, "- none", file)
  }
  const old = setup({ ...TWO, "work/features/003-x.md": row })
  put(old, SPEC, changed())
  assert.match(run(old, "--no-lab").violations, /stock\.R1\.S1/)
})

test("preflight.R6.S6 what is committed isn't checked again, even on another branch", () => {
  const dir = setup(TWO)
  git(dir, "checkout", "-qb", "work")
  put(dir, SPEC, changed())
  put(dir, "migrations/02_f.sql", FN)
  commit(dir)
  const r = run(dir, "dev")
  assert.equal(r.violations, "- none")
  assert.match(r.out, /02_f\.sql/, "the rest still compares with the main branch")
})

test("a test's block: its own lines, also when the name is on the next line or inside a group", () => {
  const text = 'describe("a", () => {\n  check(\n    "s.R1.S1 one",\n    () => {\n      a()\n    },\n  )\n\n  check("s.R1.S10 ten", () => b())\n  helper()\n})\n'
  const [one] = testBlocks(text, "s.R1.S1")
  assert.match(one, /a\(\)/)
  assert.doesNotMatch(one, /S10|b\(\)|helper/)
  const [ten] = testBlocks(text, "s.R1.S10")
  assert.match(ten, /b\(\)/)
  assert.doesNotMatch(ten, /helper/)
  const [group] = testBlocks('describe("s.R1.S1", () => {\n  it("x", () => {\n    a()\n  })\n  it("y", () => b())\n})\nit("z", () => c())\n', "s.R1.S1")
  assert.match(group, /a\(\)[\s\S]*b\(\)/)
  assert.doesNotMatch(group, /c\(\)/)
  assert.deepEqual(testBlocks(text, "s.R1.S2"), [])
})

// ── R7: a migration that changes a rule ───────────────────────────────────
test("preflight.R7.S1 preflight.R7.S2 preflight.R7.S3 a rule changed without a lab test, unless a reason is given", () => {
  const dir = setup(TWO)
  put(dir, "migrations/02_f.sql", FN)
  const r = run(dir, "--no-lab")
  assert.equal(r.code, 1)
  assert.match(r.violations, /02_f\.sql.*function public\.sell/)
  put(dir, "migrations/02_f.sql", `-- @test: none\n${FN}`)
  assert.match(run(dir, "--no-lab").violations, /02_f\.sql.*reason/)
  put(dir, "migrations/02_f.sql", `-- @test: none — only a comment changed\n${FN}`)
  const ok = run(dir, "--no-lab")
  assert.equal(ok.violations, "- none")
  assert.match(ok.out, /02_f\.sql.*only a comment changed/)
  put(dir, "migrations/02_f.sql", FN)
  put(dir, LAB, lab(check("stock.R1.S1", 7), check("stock.R1.S2", 0)))
  assert.equal(run(dir, "--no-lab").violations, "- none")
})

test("preflight.R7.S4 preflight.R7.S5 only a column, or a project without lab tests: nothing", () => {
  const dir = setup(TWO)
  put(dir, "migrations/02_f.sql", "ALTER TABLE a ADD COLUMN IF NOT EXISTS note text;\n")
  assert.equal(run(dir, "--no-lab").violations, "- none")
  const none = setup()
  put(none, "migrations/02_f.sql", FN)
  const r = run(none)
  assert.equal(r.code, 0, r.out)
  assert.doesNotMatch(r.out, /database tests|lab test/)
})

test("preflight.R7.S4 what counts as a rule", () => {
  for (const sql of [FN, "create trigger t before insert on a", "CREATE CONSTRAINT TRIGGER t AFTER", "CREATE POLICY p ON a", "ALTER TABLE a ADD CONSTRAINT c CHECK (x > 0)", "DROP TRIGGER IF EXISTS t ON a", "ALTER TABLE a ALTER COLUMN b SET NOT NULL", "CREATE UNIQUE INDEX u ON a (b)", "ALTER TABLE a DROP CONSTRAINT IF EXISTS c", "ALTER TABLE a ADD COLUMN b int CHECK (b > 0)"])
    assert.ok(changesRule(sql).length, sql)
  for (const sql of ["CREATE TABLE a (id int PRIMARY KEY)", "UPDATE a SET b = 1", "-- CREATE FUNCTION x()\nSELECT 1", "/* ADD CONSTRAINT c */ SELECT 1", "CREATE INDEX i ON a (b)", "GRANT EXECUTE ON FUNCTION x() TO y", "COMMENT ON FUNCTION x() IS 'y'", "INSERT INTO t VALUES ('CREATE POLICY p')"])
    assert.deepEqual(changesRule(sql), [], sql)
  assert.equal(testWaiver(FN), null)
  assert.deepEqual(testWaiver("-- @test: none - why"), { reason: "why" })
  assert.deepEqual(testWaiver("-- @test: none"), { reason: "" })
})

// ── R8: scenarios without a test ──────────────────────────────────────────
test("preflight.R8.S1 preflight.R8.S2 new scenarios without a test: one warning by capability", () => {
  const ids = (cap, n) => Array.from({ length: n }, (_, i) => `${cap}.R1.S${i + 1}`)
  const dir = setup({ "work/features/003-x.md": "x\n" })
  put(dir, SPEC, spec("stock", ...ids("stock", 10).map((id) => scenario(id, "ok"))))
  put(dir, "work/specs/cash/spec.md", spec("cash", ...ids("cash", 10).map((id) => scenario(id, "ok"))))
  put(dir, "src/x.test.ts", ids("stock", 4).map((id) => `it("${id} a", () => {})\n`).join(""))
  put(dir, "work/features/003-x.md", "| cash.R1.S1 | seen in Chrome | ✅ |\n| cash.R1.S2 | | ✅ |\n| cash.R1.S3 | later | ⏳ |\n")
  const r = run(dir)
  assert.equal(r.code, 0, r.out)
  const line = r.warnings.split("\n").filter((l) => /without a test/.test(l))
  assert.equal(line.length, 1)
  assert.match(line[0], /15 new or changed scenario\(s\)/)
  assert.match(line[0], /cash: R1\.S2, R1\.S3.*stock: R1\.S5/)
  assert.doesNotMatch(line[0], /cash: R1\.S1,|stock: R1\.S4/)
})

test("a violation names the change that edited the file, when it is recorded", () => {
  const dir = setup(TWO)
  startRecord(dir)
  put(dir, "work/changes/073-sell/tasks.md", "x\n")
  put(dir, "migrations/02_f.sql", FN)
  recordEdits(dir, { session: "A", files: [join(dir, "work/changes/073-sell/tasks.md")] })
  recordEdits(dir, { session: "A", files: [join(dir, "migrations/02_f.sql")] })
  assert.match(run(dir, "--no-lab").violations, /02_f\.sql` \(073-sell\)/)
})

test("nothing but .agent-kit/ is written", () => {
  const dir = setup({ [LAB]: SPY })
  put(dir, "migrations/02_c.sql", "CREATE TABLE c (id int);\n")
  const before = git(dir, "status", "--porcelain")
  run(dir)
  assert.equal(git(dir, "status", "--porcelain"), before)
  assert.ok(readdirSync(join(dir, ".agent-kit")).length)
})
