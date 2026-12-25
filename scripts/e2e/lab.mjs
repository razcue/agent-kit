#!/usr/bin/env node
// @name: lab
// @summary: The database lab and the `db applied` query on a real PGlite (installed in a temporary project): stand-ins, errors with lines, isolation, diff, recorded result.
// @usage: node scripts/e2e/lab.mjs [--pglite 0.6.4]
// @tags: [e2e, database, release]
// @test: lab.test.mjs
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const SCRIPTS = fileURLToPath(new URL("../../plugin/scripts/", import.meta.url))
export const PGLITE = "0.6.4"

/** The temporary project: migrations that use what Supabase projects use. */
export const FILES = {
  "agent-kit.json": JSON.stringify({ name: "lab", gitFlow: "read-only", db: { migrationsDir: "migrations" } }),
  "package.json": JSON.stringify({ private: true }),
  "migrations/01_base.sql": `CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE TABLE IF NOT EXISTS public._migrations (filename text PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public.items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text UNIQUE, owner uuid REFERENCES auth.users(id));
CREATE OR REPLACE FUNCTION public.mine() RETURNS uuid LANGUAGE sql AS $$ SELECT auth.uid() $$;
CREATE OR REPLACE FUNCTION public.hashed(p text) RETURNS text LANGUAGE sql AS $$ SELECT crypt(p, gen_salt('bf')) $$;
SELECT cron.schedule('nightly', '0 3 * * *', 'SELECT 1');
INSERT INTO public._migrations VALUES ('01_base.sql') ON CONFLICT DO NOTHING;
`,
  "migrations/02_change.sql": `ALTER TABLE public.items ADD COLUMN IF NOT EXISTS units numeric(18,3) NOT NULL DEFAULT 0;
CREATE OR REPLACE FUNCTION public.mine() RETURNS uuid LANGUAGE sql AS $$
  SELECT coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000')
$$;
REVOKE EXECUTE ON FUNCTION public.mine() FROM PUBLIC, anon, authenticated;
`,
  "migrations/03_once.sql": "CREATE TABLE public.once (id int);\n",
  "tests/db/a.lab.mjs": `export default async ({ check, q, val, equal, fails }) => {
  await check("e2e.R1.S1 insert", async () => { await q("INSERT INTO items (name, units) VALUES ('same', 1.5)"); equal(await val("SELECT units::float FROM items"), 1.5) })
  await check("e2e.R1.S2 unique", () => fails("INSERT INTO items (name) VALUES ('same')", [], "duplicate key"))
  await check("e2e.R1.S3 signed in", async () => { await q("SELECT set_config('request.jwt.claims', '{\\"sub\\":\\"11111111-1111-1111-1111-111111111111\\"}', false)"); equal(await val("SELECT mine()"), "11111111-1111-1111-1111-111111111111") })
  await check("e2e.R1.S4 pgcrypto", async () => equal(await val("SELECT crypt('x', h) = h FROM (SELECT hashed('x') h) s"), true))
}`,
}
FILES["tests/db/b.lab.mjs"] = FILES["tests/db/a.lab.mjs"]

async function main(argv) {
  const version = argv.includes("--pglite") ? argv[argv.indexOf("--pglite") + 1] : PGLITE
  const dir = mkdtempSync(join(tmpdir(), "agent-kit-lab-"))
  const write = (rel, text) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true })
    writeFileSync(join(dir, rel), text)
  }
  const node = (script, ...args) => {
    const r = spawnSync("node", [join(SCRIPTS, script), ...args], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8", timeout: 60_000 })
    return { code: r.status, out: r.stdout + r.stderr }
  }
  const lab = (...args) => node("db-check.mjs", "lab", ...args)
  let failed = 0
  const step = async (name, fn) => {
    try {
      await fn()
      console.log(`✓ ${name}`)
    } catch (e) {
      failed++
      console.log(`✗ ${name}\n  ${e.message}`)
    }
  }
  try {
    for (const [rel, text] of Object.entries(FILES)) write(rel, text)
    const i = spawnSync("npm", ["i", "-D", `@electric-sql/pglite@${version}`, "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: dir, encoding: "utf8", timeout: 60_000 })
    if (i.status !== 0) throw new Error(`npm install failed: ${i.stderr}`)

    await step("build: stand-ins, extensions, then nothing to do", () => {
      const r = lab("build")
      assert.match(r.out, /applied 3 migration/)
      assert.match(r.out, /not in PGlite, left out: pg_cron/)
      assert.match(lab("build").out, /up to date/)
    })
    await step("test: two files, each on its own copy", () => {
      const r = lab("test")
      assert.equal(r.code, 0, r.out)
      assert.equal(r.out.match(/4 of 4 ok/g)?.length, 2, r.out)
    })
    await step("migration: idempotent, and not", () => {
      assert.match(lab("migration", "migrations/02_change.sql").out, /✓ applied twice/)
      const r = lab("migration", "migrations/03_once.sql")
      assert.equal(r.code, 1)
      assert.match(r.out, /run 2 failed[\s\S]*already exists/)
    })
    await step("diff: the column, the function and its grants, nothing else", () => {
      const lines = lab("diff", "migrations/02_change.sql").out.trim().split("\n")
      assert.equal(lines.length, 3, lines.join("\n"))
      assert.match(lines.join("\n"), /\+ column public\.items\.units/)
      assert.match(lines.join("\n"), /~ function public\.mine\(\) \(\+\d+ −\d+ lines\)/)
      assert.match(lines.join("\n"), /~ grants on function public\.mine\(\)/)
    })
    await step("an error names its line", () => {
      write("migrations/04_bad.sql", "SELECT 1;\n\nSELECT nope;\n")
      assert.match(lab("build").out, /04_bad\.sql:3: column "nope" does not exist/)
      rmSync(join(dir, "migrations/04_bad.sql"))
    })
    await step("db applied: the real query, recorded by release", async () => {
      const sql = node("db-check.mjs", "applied").out
      const { Lab } = await import(pathToFileURL(join(SCRIPTS, "db-lab.mjs")).href)
      const { db } = await new Lab(dir).at()
      const { rows } = await db.query(sql.replace(/;\s*$/, ""))
      const empty = (await db.query((await import(pathToFileURL(join(SCRIPTS, "db-check.mjs")).href)).appliedSql([], "x").replace(/;\s*$/, ""))).rows
      await db.close()
      assert.deepEqual(rows[0].applied.missing, ["02_change.sql", "03_once.sql"])
      assert.equal(rows.length, 1)
      assert.deepEqual([empty[0].applied.total, empty[0].applied.missing], [0, []])
      write("r.json", JSON.stringify(rows))
      assert.match(node("release.mjs", "record", "prod", "r.json").out, /1 migration\(s\) applied, 2 missing/)
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  console.log(failed ? `FAIL — ${failed} step(s)` : `PASS — database lab on PGlite ${version}`)
  return failed ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2)).then((code) => process.exit(code))
