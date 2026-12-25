import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { appliedSql, checkMigration, guardTarget, parseTargets, pgEnv, pickTarget, prodfixNew, runSequence, targetUrl } from "../plugin/scripts/db-check.mjs"
import { check } from "../plugin/scripts/scripts.mjs"

const ROOT = fileURLToPath(new URL("../", import.meta.url))
const CLI = join(ROOT, "cli/index.mjs")
const cli = (...args) => spawnSync("node", [CLI, ...args], { encoding: "utf8" })
const tmp = (p = "ak-db-") => join(mkdtempSync(join(tmpdir(), p)), "p")
const cfg = (dir) => JSON.parse(readFileSync(join(dir, "agent-kit.json"), "utf8"))
const LOCAL = { name: "local", kind: "local", urlEnv: "LOCAL_DB_URL" }
const DEV = { name: "dev", kind: "dev", urlEnv: "DEV_DB_URL" }

/** A fake psql: records calls; `fail` maps a call number (1-based) to an error text. */
const fakePsql = ({ env = "dev", fail = {} } = {}) => {
  const calls = []
  const psql = (_url, args) => {
    calls.push(args)
    const n = calls.length
    if (args.includes("-c") && /_env/.test(args[args.indexOf("-c") + 1])) return env === null ? { status: 1, stdout: "", stderr: 'relation "public._env" does not exist' } : { status: 0, stdout: `${env}\n`, stderr: "" }
    return fail[n] ? { status: 3, stdout: "", stderr: fail[n] } : { status: 0, stdout: "", stderr: "" }
  }
  return { psql, calls }
}

test("database.R1.S1 two targets from flags, no URL stored", () => {
  const dir = tmp()
  const r = cli("init", dir, "--yes", "--name", "shop", "--apps", "app", "--git", "pr", "--db-target", "local:local:LOCAL_DB_URL,dev:dev:DEV_DB_URL")
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(cfg(dir).db.targets, [LOCAL, DEV])
  assert.doesNotMatch(readFileSync(join(dir, "agent-kit.json"), "utf8"), /postgres(ql)?:\/\//)
})

test("database.R1.S2 defaults: one local target from DATABASE_URL, supabase/migrations", () => {
  const dir = tmp()
  assert.equal(cli("init", dir, "--yes", "--name", "shop", "--apps", "app", "--git", "pr").status, 0)
  assert.deepEqual(cfg(dir).db, { targets: [{ name: "local", kind: "local", urlEnv: "DATABASE_URL" }], migrationsDir: "supabase/migrations" })
})

test("database.R1.S3 a production target is refused, nothing written", () => {
  assert.throws(() => parseTargets("prod:production:PROD_URL"), /kind must be local, dev, staging or test/)
  const dir = tmp()
  const r = cli("init", dir, "--yes", "--name", "shop", "--apps", "app", "--git", "pr", "--db-target", "prod:production:PROD_URL")
  assert.equal(r.status, 1)
  assert.ok(!existsSync(join(dir, "agent-kit.json")))
})

test("database.R1.S4 upgrade keeps targets and the migrations folder", () => {
  const dir = tmp()
  cli("init", dir, "--yes", "--name", "shop", "--apps", "app", "--git", "pr", "--db-target", "dev:dev:DEV_DB_URL", "--migrations-dir", "migrations")
  assert.equal(cli("upgrade", dir, "--yes").status, 0)
  assert.deepEqual(cfg(dir).db, { targets: [DEV], migrationsDir: "migrations" })
})

test("database.R2.S1 database.R2.S2 database.R2.S3 one target is used; several need a name; unknown names and unset vars refused", () => {
  assert.equal(pickTarget([LOCAL]).name, "local")
  assert.throws(() => pickTarget([LOCAL, DEV]), /several targets: local, dev; pass --target/)
  assert.equal(pickTarget([LOCAL, DEV], "dev").name, "dev")
  assert.throws(() => pickTarget([LOCAL], "staging"), /no target "staging" \(targets: local\)/)
  assert.throws(() => targetUrl(LOCAL, {}), /LOCAL_DB_URL is not set/)
  assert.equal(targetUrl(LOCAL, { LOCAL_DB_URL: "postgres://u:p@127.0.0.1:54322/postgres" }), "postgres://u:p@127.0.0.1:54322/postgres")
})

test("database.R3.S1 a production _env is refused after only the _env query", () => {
  const { psql, calls } = fakePsql({ env: "production" })
  const r = checkMigration("x.sql", { target: DEV, url: "postgres://u:p@db.dev.example.com/postgres", psql, forbidden: [] })
  assert.equal(r.ok, false)
  assert.match(r.message, /refused: _env is production/)
  assert.equal(calls.length, 1)
})

test("database.R3.S2 a forbidden host is refused before connecting", () => {
  const { psql, calls } = fakePsql()
  const r = runSequence(["seed.sql"], { target: DEV, url: "postgres://u:p@erp.example.com:5432/postgres", psql, forbidden: ["erp.example.com"] })
  assert.equal(r.ok, false)
  assert.match(r.message, /erp\.example\.com.*forbidden/)
  assert.equal(calls.length, 0)
})

test("database.R3.S3 local without _env runs; the same database as a dev target is refused", () => {
  const url = "postgres://postgres:postgres@127.0.0.1:54322/postgres"
  assert.equal(guardTarget(LOCAL, url, null, []), null)
  assert.match(guardTarget(DEV, url, null, []) ?? "", /no _env row on a dev target/)
  assert.match(guardTarget(DEV, url, "staging", []) ?? "", /_env is staging, target is dev/)
  assert.match(guardTarget(LOCAL, "postgres://u:p@db.example.com/postgres", "dev", []) ?? "", /not a local host/)
})

test("database.R4.S1 database.R4.S2 a migration is applied twice; the second failure is reported", () => {
  const ok = fakePsql({ env: null })
  const r1 = checkMigration("m.sql", { target: LOCAL, url: "postgres://u:p@localhost/db", psql: ok.psql, forbidden: [] })
  assert.equal(r1.ok, true)
  assert.match(r1.message, /✓ applied twice/)
  assert.equal(ok.calls.filter((a) => a.includes("-f")).length, 2)
  assert.ok(ok.calls.every((a) => !a.includes("-f") || a.includes("ON_ERROR_STOP=1")))
  const bad = fakePsql({ env: null, fail: { 3: 'ERROR:  relation "x" already exists' } })
  const r2 = checkMigration("m.sql", { target: LOCAL, url: "postgres://u:p@localhost/db", psql: bad.psql, forbidden: [] })
  assert.equal(r2.ok, false)
  assert.match(r2.message, /run 2 failed[\s\S]*already exists/)
})

test("database.R5.S1 database.R5.S2 a sequence runs in order and stops at the first failure", () => {
  const ok = fakePsql({ env: "dev" })
  const r1 = runSequence(["seed.sql", "purge.sql", "seed.sql"], { target: DEV, url: "postgres://u:p@db.dev.example.com/db", psql: ok.psql, forbidden: [] })
  assert.equal(r1.ok, true)
  assert.equal((r1.message.match(/✓/g) ?? []).length, 3)
  const bad = fakePsql({ env: "dev", fail: { 3: 'ERROR:  update or delete on table "facturas" violates foreign key constraint … on table "factura_lineas" (23503)' } })
  const r2 = runSequence(["seed.sql", "purge.sql", "seed.sql"], { target: DEV, url: "postgres://u:p@db.dev.example.com/db", psql: bad.psql, forbidden: [] })
  assert.equal(r2.ok, false)
  assert.match(r2.message, /✗ purge\.sql[\s\S]*factura_lineas/)
  assert.equal(bad.calls.filter((a) => a.includes("-f")).length, 2, "stopped after purge")
})

test("database.R6.S1 database.R6.S2 database.R6.S3 the applied-migrations query is read-only, escapes quotes and returns one row", () => {
  const sql = appliedSql(["0001_a.sql", "0002_b.sql", "0003_o'brien.sql"], "supabase/migrations")
  assert.match(sql, /jsonb_build_object[\s\S]*'list', '[0-9a-f]{12}'[\s\S]*'missing'/)
  assert.match(sql, /\('0001_a\.sql'\)[\s\S]*\('0002_b\.sql'\)/)
  assert.match(sql, /'0003_o''brien\.sql'/)
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|GRANT)\b/i)
  assert.match(sql, /_migrations/)
})

test("database.R7.S1 database.R7.S2 prod-fix scaffold: four steps and a report, never overwritten", () => {
  const dir = mkdtempSync(join(tmpdir(), "ak-prodfix-"))
  const rel = prodfixNew(dir, "pinar-vueltos", "2026-11-13")
  assert.equal(rel, "scripts/prod/2026-11-13-pinar-vueltos")
  assert.deepEqual(readdirSync(join(dir, rel)).sort(), ["1-detect.sql", "2-simulate.sql", "3-apply.sql", "4-verify.sql", "README.md"])
  for (const f of ["1-detect.sql", "2-simulate.sql", "3-apply.sql", "4-verify.sql"]) assert.match(readFileSync(join(dir, rel, f), "utf8"), /@reads[\s\S]*@writes/, f)
  assert.match(readFileSync(join(dir, rel, "2-simulate.sql"), "utf8"), /BEGIN;[\s\S]*RAISE EXCEPTION 'SIMULATION, nothing changed/)
  const apply = readFileSync(join(dir, rel, "3-apply.sql"), "utf8")
  assert.ok(apply.indexOf("Data changed since detect") < apply.indexOf("-- The fix"), "guard before the fix")
  writeFileSync(join(dir, rel, "README.md"), "mine")
  assert.throws(() => prodfixNew(dir, "pinar-vueltos", "2026-11-13"), /already exists/)
  assert.equal(readFileSync(join(dir, rel, "README.md"), "utf8"), "mine")
})

test("database.R3 the URL reaches psql through PG* variables, not the command line", () => {
  assert.deepEqual(pgEnv("postgres://user:p%40ss@127.0.0.1:54322/postgres?sslmode=require"), {
    PGHOST: "127.0.0.1", PGPORT: "54322", PGUSER: "user", PGPASSWORD: "p@ss", PGDATABASE: "postgres", PGSSLMODE: "require",
  })
})

test("database.R8.S1 database.R8.S3 prod-fix is installed only for Supabase projects and removed when Supabase goes", () => {
  const blank = tmp()
  cli("init", blank, "--yes", "--kind", "blank", "--name", "b", "--git", "pr")
  assert.ok(!existsSync(join(blank, ".claude/skills/prod-fix")))
  assert.equal(cfg(blank).db, undefined, "no db settings without Supabase")
  const app = tmp()
  cli("init", app, "--yes", "--name", "a", "--apps", "app", "--git", "pr")
  assert.ok(existsSync(join(app, ".claude/skills/prod-fix/SKILL.md")))
  const existing = tmp()
  mkdirSync(existing, { recursive: true })
  writeFileSync(join(existing, "package.json"), JSON.stringify({ name: "e", dependencies: { "@supabase/supabase-js": "^2" } }))
  cli("init", existing, "--yes", "--kind", "existing", "--name", "e", "--git", "pr")
  assert.ok(existsSync(join(existing, ".claude/skills/prod-fix/SKILL.md")))
  writeFileSync(join(existing, "package.json"), JSON.stringify({ name: "e" }))
  rmSync(join(existing, "supabase"), { recursive: true, force: true })
  cli("upgrade", existing, "--yes")
  assert.ok(!existsSync(join(existing, ".claude/skills/prod-fix")))
})

test("database.R7.S3 the script registry accepts a new production fix as it is", () => {
  const dir = mkdtempSync(join(tmpdir(), "ak-prodfix-"))
  prodfixNew(dir, "a", "2026-11-13")
  prodfixNew(dir, "b", "2026-11-13")
  assert.deepEqual(check(dir).errors, [])
})
