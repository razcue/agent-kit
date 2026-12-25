import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { Lab, catalogDiff, chain, checkTwice, extensionsIn, lineDelta, sqlError, withoutExtensions } from "../plugin/scripts/db-lab.mjs"
import { testFiles } from "../plugin/scripts/specs.mjs"
import { isLogic, isTest } from "../plugin/scripts/tdd.mjs"
import { installFakePGlite } from "./helpers/fake-pglite.mjs"
import { SCRIPTS, project, put } from "./helpers/work-fixture.mjs"

const T = (name, safe = true) => `CREATE TABLE ${safe ? "IF NOT EXISTS " : ""}${name} (id int);\n`
const CONFIG = (lab) => JSON.stringify({ name: "p", gitFlow: "read-only", db: { migrationsDir: "migrations", ...(lab ? { lab } : {}) } })
const withLab = (files, lab) => {
  const dir = project({ ...files, "agent-kit.json": CONFIG(lab) })
  installFakePGlite(dir)
  return dir
}
const run = (dir, ...args) => {
  const r = spawnSync("node", [join(SCRIPTS, "db-check.mjs"), "lab", ...args], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8", timeout: 30_000 })
  return { code: r.status, out: r.stdout + r.stderr }
}
const TWO = { "migrations/01_a.sql": T("a"), "migrations/02_b.sql": T("b") }
const snapshots = (dir) => readdirSync(join(dir, ".agent-kit/lab")).filter((f) => f.endsWith(".tgz"))

test("lab.R1.S1 lab.R1.S2 a second build applies nothing; a new migration is applied alone on the snapshot", async () => {
  const dir = withLab(TWO)
  assert.match(run(dir, "build").out, /applied 2 migration\(s\)/)
  assert.match(run(dir, "build").out, /up to date: 2 migration\(s\)/)
  put(dir, "migrations/03_c.sql", T("c"))
  const { db, applied } = await new Lab(dir).at()
  assert.deepEqual(applied, ["03_c.sql"])
  assert.equal((await db.query("")).rows[0].tables, "a,b,c")
  put(dir, "migrations/02_b.sql", T("b2"))
  assert.deepEqual((await new Lab(dir).at()).applied, ["01_a.sql", "02_b.sql", "03_c.sql"], "an edited migration rebuilds from there")
})

test("lab.R1.S3 a failing migration stops the build with file, line and error, and leaves no snapshot", () => {
  const dir = withLab({ ...TWO, "migrations/02_b.sql": "-- one\n-- two\nBOOM\n" })
  const r = run(dir, "build")
  assert.equal(r.code, 1)
  assert.match(r.out, /02_b\.sql:3: boom happened/)
  assert.equal(existsSync(join(dir, ".agent-kit/lab")), false)
})

test("lab.R1.S4 the skip list: left out and named with its reason; no reason or an unknown file is an error", () => {
  const files = { ...TWO, "migrations/02_b.sql": "BOOM" }
  const r = run(withLab(files, { skip: { "02_b.sql": "needs a real user" } }), "build")
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /skipped 02_b\.sql: needs a real user/)
  assert.match(run(withLab(files, { skip: { "02_b.sql": "" } }), "build").out, /needs a reason for: 02_b\.sql/)
  assert.match(run(withLab(files, { skip: { "09_x.sql": "x" } }), "build").out, /don't exist: 09_x\.sql/)
})

test("lab.R2.S1 lab.R2.S2 each test file has its own copy; a failed check names its scenario and both values", () => {
  const insert = `export default async ({ check, db }) => { await check("x.R1.S1 insert", () => db.exec("CREATE TABLE same (id int)")) }`
  const dir = withLab({ ...TWO, "tests/db/1.lab.mjs": insert, "tests/db/2.lab.mjs": insert })
  const ok = run(dir, "test")
  assert.equal(ok.code, 0, ok.out)
  assert.equal(ok.out.match(/1 of 1 ok/g).length, 2)
  put(dir, "tests/db/3.lab.mjs", `export default async ({ check, equal, fails }) => {
    await check("stock.R1.S1 units", () => equal(500, 485))
    await check("stock.R1.S2 error", () => fails("BOOM", [], "boom"))
    await check("stock.R1.S3 no error", () => fails("fine", [], "boom"))
  }`)
  const bad = run(dir, "test", "3.lab")
  assert.equal(bad.code, 1)
  assert.match(bad.out, /1 of 3 ok/)
  assert.match(bad.out, /stock\.R1\.S1 units\n\s+expected 485, got 500/)
  assert.match(bad.out, /stock\.R1\.S3 no error\n\s+expected an error with "boom", but the query succeeded/)
  assert.doesNotMatch(bad.out, /1\.lab\.mjs/, "only the named file")
})

test("lab.R2.S2 a file that runs no check, or stops, is a failure", () => {
  const dir = withLab({ ...TWO, "tests/db/1.lab.mjs": "export default async () => {}", "tests/db/2.lab.mjs": "export const x = 1", "tests/db/3.lab.mjs": `export default async () => { throw new Error("oops") }` })
  const r = run(dir, "test")
  assert.equal(r.code, 1)
  assert.match(r.out, /no checks ran[\s\S]*must export a default function[\s\S]*oops/)
  assert.match(run(dir, "test", "nothing").out, /no lab test matches nothing/)
})

test("lab.R2.S3 lab tests cover scenarios in the trace, but aren't the test runner's nor untested logic", () => {
  const dir = withLab({ "tests/db/012.lab.mjs": `check("stock.R1.S1 …")` })
  assert.deepEqual(testFiles(dir).map((f) => f.path), ["tests/db/012.lab.mjs"])
  assert.equal(isTest("tests/db/012.lab.mjs"), false)
  assert.equal(isLogic("tests/db/012.lab.mjs"), false)
})

test("lab.R3.S1 a migration is applied twice on the migrations before it", async () => {
  const dir = withLab({ ...TWO, "migrations/02_b.sql": T("b", false), "migrations/03_c.sql": "BOOM" })
  const bad = run(dir, "migration", "migrations/02_b.sql")
  assert.equal(bad.code, 1)
  assert.match(bad.out, /02_b\.sql: run 2 failed\n.*relation "b" already exists/)
  const good = await checkTwice(new Lab(dir), "migrations/01_a.sql")
  assert.deepEqual(good, { ok: true, message: "✓ applied twice in the lab, after 0 migration(s): 01_a.sql" })
  assert.match(run(dir, "migration", "nope.sql").out, /no such file: nope\.sql/)
})

test("lab.R4.S1 the difference between two catalogs", () => {
  const f = (def, name = "public.f()") => ({ kind: "function", name, def })
  assert.deepEqual(catalogDiff([f("a\nb\nc"), f("x", "public.g()")], [f("a\nB\nc\nd"), f("x", "public.g()")]), ["~ function public.f() (+2 −1 lines)"])
  const table = [{ kind: "table", name: "public.t", def: "" }, { kind: "column", name: "public.t.id", def: "integer" }, { kind: "grants", name: "table public.t", def: "{a}" }]
  assert.deepEqual(catalogDiff([], table), ["+ table public.t", "+ grants on table public.t: {a}"], "a new table's columns aren't repeated")
  assert.deepEqual(catalogDiff(table, []), ["- table public.t"])
  assert.deepEqual(catalogDiff(table, [table[0], { ...table[1], def: "bigint" }, { ...table[2], def: "{b}" }]), ["~ column public.t.id: integer → bigint", "~ grants on table public.t: {a} → {b}"])
  assert.deepEqual(catalogDiff(table, table), [])
  assert.deepEqual(lineDelta("a\na", "a"), { added: 0, removed: 1 })
})

test("lab.R5.S1 at most 3 snapshots, the last used ones; gc keeps one; an unreadable one is rebuilt", async () => {
  const dir = withLab({ "migrations/01_a.sql": T("a") })
  const lab = async () => (await new Lab(dir).at()).hash
  const first = await lab()
  for (const n of [2, 3]) {
    put(dir, `migrations/0${n}_x.sql`, T(`x${n}`))
    await lab()
  }
  const old = new Date(Date.now() - 60_000)
  for (const f of snapshots(dir)) if (!f.startsWith(first)) utimesSync(join(dir, ".agent-kit/lab", f), old, old)
  put(dir, "migrations/04_x.sql", T("x4"))
  await lab()
  assert.equal(snapshots(dir).length, 3)
  assert.ok(snapshots(dir).some((f) => f.startsWith(first)), "the oldest used one goes, not the first built")
  assert.match(run(dir, "gc").out, /deleted 2 snapshot\(s\)/)
  writeFileSync(join(dir, ".agent-kit/lab", snapshots(dir)[0]), "broken")
  assert.match(run(dir, "build").out, /applied 4 migration\(s\)|up to date/)
  assert.equal(run(dir, "build").code, 0)
})

test("lab.R6.S1 without PGlite: the install command, exit 1, nothing installed", () => {
  const dir = project({ ...TWO, "agent-kit.json": CONFIG(), "package.json": "{}" })
  for (const args of [["build"], ["test"], ["diff", "migrations/01_a.sql"]]) {
    const r = run(dir, ...args)
    assert.equal(r.code, 1)
    assert.match(r.out, /npm i -D @electric-sql\/pglite/)
  }
  assert.equal(existsSync(join(dir, "node_modules")), false)
})

test("lab: extensions PGlite lacks are blanked without moving lines; the chain depends on order, text and skips", () => {
  const sql = "SELECT 1;\nCREATE EXTENSION IF NOT EXISTS pg_cron\n  WITH SCHEMA x;\ncreate extension \"uuid-ossp\";\nSELECT 2;"
  assert.deepEqual(extensionsIn([sql]), ["pg_cron", "uuid-ossp"])
  const out = withoutExtensions(sql, new Set(["pg_cron"]))
  assert.equal(out.split("\n").length, 5)
  assert.doesNotMatch(out, /pg_cron/)
  assert.match(out, /uuid-ossp/)
  const m = (name, text, skip) => ({ name, sql: text, skip })
  assert.equal(chain([]).length, 1)
  assert.notDeepEqual(chain([m("a", "1"), m("b", "2")]), chain([m("b", "2"), m("a", "1")]))
  assert.notEqual(chain([m("a", "1")])[1], chain([m("a", "1", "why")])[1])
  assert.equal(sqlError("f.sql", "a\nb", { message: "bad", position: "3", hint: "h" }), "f.sql:2: bad\n  hint: h")
})
