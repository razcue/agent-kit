import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { listId } from "../plugin/scripts/db-check.mjs"
import { deployHeader, fixApplied, isOldFix, parseApplied, planSteps } from "../plugin/scripts/release.mjs"
import { SCRIPTS, git, project, put } from "./helpers/work-fixture.mjs"

const commit = (dir, message) => {
  git(dir, "add", "-A")
  git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "-c", "core.hooksPath=/dev/null", "commit", "-q", "--allow-empty", "-m", message)
}
/** A project whose `prod` branch is what is deployed; work goes on in `dev`. */
const setup = (files = {}) => {
  const dir = project({ "agent-kit.json": JSON.stringify({ name: "p", gitFlow: "read-only", mainBranch: "prod", db: { migrationsDir: "migrations" } }), "migrations/01_a.sql": "SELECT 1;", ".gitignore": ".agent-kit/\n", ...files }, "prod")
  commit(dir, "base")
  git(dir, "switch", "-q", "-c", "dev")
  return dir
}
const node = (dir, script, args, input) => {
  const r = spawnSync("node", [join(SCRIPTS, script), ...args], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8", input })
  return { code: r.status, out: r.stdout + r.stderr }
}
const release = (dir, ...args) => node(dir, "release.mjs", args)
const names = (dir) => ["migrations"].flatMap(() => git(dir, "ls-files", "--cached", "--others", "--exclude-standard", "migrations").trim().split("\n").map((f) => f.slice(11)).sort())
const result = (files, missing) => JSON.stringify([{ applied: { list: listId(files), total: files.length, missing } }])
const record = (dir, missing = []) => node(dir, "release.mjs", ["record", "prod", "-"], result(names(dir), missing))
const ledger = (dir) => JSON.parse(readFileSync(join(dir, "work/releases.json"), "utf8"))
const steps = (out) => [...out.matchAll(/^\d+\. .*?(?:`([^`]+)`|\*\*(code)\*\*)/gm)].map((m) => (m[2] ?? m[1]).replace("migrations/", ""))

test("release.R1.S1 release.R1.S2 before the code, the code, after the code; the last one must wait", () => {
  const dir = setup()
  record(dir)
  put(dir, "migrations/02_drop.sql", "-- @deploy: after-code\nSELECT 1;")
  put(dir, "migrations/03_new.sql", "SELECT 1;")
  commit(dir, "feat: two migrations")
  const { out } = release(dir, "plan")
  assert.deepEqual(steps(out), ["03_new.sql", "code", "02_drop.sql"])
  assert.match(out, /## Do not run yet\n- `02_drop\.sql` — waits for the code/)
  release(dir, "mark", "prod", "code", "03_new.sql")
  const after = release(dir, "plan").out
  assert.deepEqual(steps(after), ["02_drop.sql"])
  assert.doesNotMatch(after, /Do not run yet/)
})

test("release.R1.S3 an explicit dependency comes first, even a production fix before the code", () => {
  const dir = setup()
  record(dir)
  put(dir, "migrations/02_b.sql", "-- @requires: scripts/prod/2026-12-04-split\nSELECT 1;")
  put(dir, "scripts/prod/2026-12-04-split/3-apply.sql", "SELECT 1;")
  commit(dir, "feat: b")
  const { out } = release(dir, "plan")
  assert.deepEqual(steps(out), ["scripts/prod/2026-12-04-split", "02_b.sql", "code"])
  assert.match(out, /- `02_b\.sql` — waits for `scripts\/prod\/2026-12-04-split`/)
  put(dir, "migrations/02_b.sql", "-- @requires: ghost\nSELECT 1;")
  assert.match(release(dir, "plan").out, /no migration or production fix "ghost"/)
})

test("release.R1.S4 nothing pending", () => {
  const dir = setup()
  record(dir)
  const { code, out } = release(dir, "plan")
  assert.equal(code, 0)
  assert.match(out, /recorded on \d{4}-\d\d-\d\d[\s\S]*prod is up to date/)
})

test("release.R1.S5 a cycle names its items", () => {
  const m = (id, requires, deploy = "before-code") => ({ id, kind: "migration", deploy, requires })
  assert.throws(() => planSteps([m("a", ["b"]), m("b", ["a"]), m("c", [])], false), /require each other: a → b → a/)
  assert.throws(() => planSteps([m("a", ["b"]), m("b", [], "after-code")], true), /require each other/, "before the code, but needs something after it")
  assert.deepEqual(planSteps([], false), { steps: [], blocked: [] })
})

test("release.R2.S1 release.R2.S3 the pasted result: only the missing ones and later files are pending", () => {
  const dir = setup({ "migrations/02_b.sql": "SELECT 1;", "migrations/03_c.sql": "SELECT 1;" })
  const query = node(dir, "db-check.mjs", ["applied"]).out
  const list = query.match(/'list', '([0-9a-f]+)'/)[1]
  put(dir, "migrations/04_later.sql", "SELECT 1;")
  const pasted = `Result:\n${JSON.stringify([{ applied: JSON.stringify({ list, total: 3, missing: ["02_b.sql"] }) }], null, 2)}\n`
  put(dir, ".agent-kit/scratch/r.json", pasted)
  assert.match(release(dir, "record", "prod", join(dir, ".agent-kit/scratch/r.json")).out, /2 migration\(s\) applied, 1 missing/)
  assert.deepEqual(steps(release(dir, "plan").out), ["02_b.sql", "04_later.sql"])
})

test("release.R2.S2 anything else is refused and the ledger stays as it was", () => {
  const dir = setup()
  const bad = [["hello", /not the result/], ['[{"filename":"01_a.sql","status":"ok"}]', /not the result/], [result(["other.sql"], []), /migrations changed/], [result(names(dir), ["zz.sql"]), /doesn't match/], [JSON.stringify({ list: "../../../agent-kit", total: 1, missing: [] }), /migrations changed/]]
  for (const [text, why] of bad) {
    const r = node(dir, "release.mjs", ["record", "prod", "-"], text)
    assert.equal(r.code, 1, text)
    assert.match(r.out, why)
  }
  assert.equal(existsSync(join(dir, "work/releases.json")), false)
  assert.throws(() => parseApplied(""), /not the result/)
})

test("release.R2.S4 a fix counts as applied by its report", () => {
  const row = (r) => `| Step | Script | Result |\n|---|---|---|\n| Apply | \`3-apply.sql\` | ${r} |\n`
  for (const yes of ["2026-11-17: applied", "Prod 2026-12-09: «APLICADO 4»", "not needed (nothing to repair)"]) assert.equal(fixApplied(row(yes)), true, yes)
  for (const no of ["", "—", " - "]) assert.equal(fixApplied(row(no)), false, no)
  for (const what of ["dev: 50 positions deleted", "v_aplicar = false: stopped by the guard"]) assert.equal(fixApplied(row(what)), "unclear", what)
  assert.equal(fixApplied("# no table"), false)

  const dir = setup({
    "scripts/prod/a/3-apply.sql": "", "scripts/prod/a/README.md": row("2026-11-17: applied"),
    "scripts/prod/b/3-apply.sql": "", "scripts/prod/b/README.md": row(""),
    "scripts/prod/c/1-detect.sql": "",
  })
  record(dir)
  const { out } = release(dir, "plan")
  assert.deepEqual(steps(out), ["scripts/prod/b"])
  assert.match(out, /1 production fix\(es\) count as applied/)
})

test("release.R2.S5 an old fix without a result comes with a warning", () => {
  const now = Date.parse("2026-12-25")
  assert.equal(isOldFix("scripts/prod/2026-11-23-x", now), true)
  assert.equal(isOldFix("scripts/prod/2026-12-20-x", now), false)
  assert.equal(isOldFix("scripts/prod/no-date", now), false)
  const dir = setup({ "scripts/prod/2020-01-01-x/3-apply.sql": "" })
  record(dir)
  assert.match(release(dir, "plan").out, /never reported as applied: `scripts\/prod\/2020-01-01-x`[\s\S]*still wanted/)
})

test("release.R3.S1 marks are by hand and all or nothing; a later query corrects them", () => {
  const dir = setup({ "migrations/02_b.sql": "SELECT 1;" })
  const r = release(dir, "mark", "prod", "01_a.sql", "x.sql")
  assert.equal(r.code, 1)
  assert.match(r.out, /no migration or production fix "x\.sql"/)
  assert.equal(existsSync(join(dir, "work/releases.json")), false)
  assert.equal(release(dir, "mark", "prod", "02").code, 0, "by its number")
  assert.equal(ledger(dir).envs.prod.marked["02_b.sql"].by, "hand")
  assert.match(release(dir, "plan").out, /only marks made by hand/)
  assert.match(record(dir, ["02_b.sql"]).out, /02_b\.sql was marked by hand, but the database doesn't have it/)
  assert.deepEqual(steps(release(dir, "plan").out), ["02_b.sql"])
})

test("release.R4.S1 no record yet: how to get one, no steps", () => {
  const { code, out } = release(setup(), "plan")
  assert.equal(code, 0)
  assert.match(out, /agent-kit db applied[\s\S]*release record prod/)
  assert.doesNotMatch(out, /Steps|01_a/)
})

test("release.R5.S1 the order in the ledger wins over the header", () => {
  const dir = setup()
  record(dir)
  put(dir, "migrations/02_b.sql", "-- @deploy: before-code\nSELECT 1;")
  commit(dir, "feat: b")
  assert.deepEqual(steps(release(dir, "plan").out), ["02_b.sql", "code"])
  assert.equal(release(dir, "order", "02_b.sql", "after-code").code, 0)
  assert.deepEqual(steps(release(dir, "plan").out), ["code", "02_b.sql"])
  assert.equal(release(dir, "order", "02_b.sql", "later").code, 1)
  assert.deepEqual(deployHeader("-- @deploy after-code\n-- @requires: a.sql, b.sql"), { deploy: "after-code", requires: ["a.sql", "b.sql"] })
})

test("release.R6.S1 the facts of a range: 4 commits, 2 migrations, 1 variable, nothing else", () => {
  const dir = setup({ "app.ts": "process.env.OLD_KEY\n" })
  put(dir, "migrations/02_b.sql", "SELECT 1;")
  commit(dir, "feat: b")
  put(dir, "migrations/03_c.sql", "SELECT 1;")
  commit(dir, "feat: c")
  put(dir, "app.ts", "process.env.OLD_KEY\nconst k = process.env.NEW_KEY + process.env.OLD_KEY\n")
  commit(dir, "feat: key")
  put(dir, "app.test.ts", "process.env.ONLY_IN_TESTS\n")
  put(dir, "notes.md", "process.env.NOT_CODE\n")
  commit(dir, "docs: notes")
  for (const args of [[], ["4"], ["prod..HEAD"]]) {
    const { out } = release(dir, "message", ...args)
    assert.equal(out.match(/^- /gm).length, 7, out)
    assert.match(out, /- 02_b\.sql\n- 03_c\.sql/)
    assert.match(out, /variables\n- NEW_KEY$/m)
  }
  assert.match(release(dir, "message", "--output=x").out, /no such range/)
  assert.equal(existsSync(join(dir, "x")), false)
})

test("release.R7.S1 no command changes refs or the index", () => {
  const dir = setup()
  record(dir)
  put(dir, "migrations/02_b.sql", "SELECT 1;")
  commit(dir, "feat: b")
  const state = () => [git(dir, "for-each-ref"), git(dir, "rev-parse", "HEAD"), readFileSync(join(dir, ".git/index")).toString("hex")]
  const before = state()
  for (const args of [["plan"], ["message"], ["mark", "prod", "02_b.sql", "code"], ["order", "02_b.sql", "after-code"], ["plan"]]) assert.equal(release(dir, ...args).code, 0, args.join(" "))
  assert.deepEqual(state(), before)
})
