#!/usr/bin/env node
// Database lab: a disposable PostgreSQL (PGlite, the project's own devDependency)
// with stand-ins for Supabase and every migration applied, kept as a snapshot.
// For checks an agent can run without a real database. It is not Supabase: roles,
// pg_cron runs, concurrency and timing still need a real target (db-check.mjs).
//
//   node db-lab.mjs build                      apply what's new, save a snapshot
//   node db-lab.mjs test [words…]              run tests/db/*.lab.mjs, each on its own copy
//   node db-lab.mjs migration <file>           apply twice on the migrations before it
//   node db-lab.mjs diff <file>                functions, tables, columns, grants it changes
//   node db-lab.mjs gc                         keep only the last used snapshot
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { basename, join, relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { STATE_DIR, findProjectDir, readProject } from "./config.mjs"
import { dbConfig } from "./db-check.mjs"

export const MAX_SNAPSHOTS = 3
export const TESTS_DIR = "tests/db"
/** Result of the last whole run of the lab tests, for preflight. */
export const LAST_RUN = `${STATE_DIR}/lab/last-run.json`
const PACKAGE = "@electric-sql/pglite"
const LIMITS = "PGlite is not Supabase: check roles, pg_cron runs, concurrency and timing on a real target."

/** What Supabase has before the first migration. Changing it invalidates every snapshot. */
export const STAND_INS = `
DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','authenticator','supabase_admin','supabase_auth_admin','supabase_storage_admin','dashboard_user'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', r); END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA storage; CREATE SCHEMA cron; CREATE SCHEMA net;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
CREATE TABLE auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), instance_id uuid, aud text, role text, email text UNIQUE,
  encrypted_password text, phone text, email_confirmed_at timestamptz, phone_confirmed_at timestamptz, confirmed_at timestamptz,
  invited_at timestamptz, confirmation_token text, confirmation_sent_at timestamptz, recovery_token text, recovery_sent_at timestamptz,
  email_change text, email_change_token_new text, email_change_token_current text, last_sign_in_at timestamptz,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb, is_super_admin boolean, is_sso_user boolean DEFAULT false, is_anonymous boolean DEFAULT false,
  banned_until timestamptz, deleted_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE auth.identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider_id text, user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  identity_data jsonb, provider text, email text, last_sign_in_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE auth.sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE auth.refresh_tokens (id bigserial PRIMARY KEY, token text, user_id text, session_id uuid, revoked boolean, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(auth.jwt() ->> 'sub', '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT auth.jwt() ->> 'role' $$;
CREATE FUNCTION auth.email() RETURNS text LANGUAGE sql STABLE AS $$ SELECT auth.jwt() ->> 'email' $$;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean DEFAULT false, file_size_limit bigint, allowed_mime_types text[], created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id), name text, owner uuid, metadata jsonb, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
CREATE TABLE cron.job (jobid bigserial PRIMARY KEY, jobname text, schedule text, command text, active boolean DEFAULT true);
CREATE TABLE cron.job_run_details (jobid bigint, runid bigserial, status text, return_message text, start_time timestamptz, end_time timestamptz);
CREATE FUNCTION cron.schedule(text, text, text) RETURNS bigint LANGUAGE sql AS $$ DELETE FROM cron.job WHERE jobname = $1; INSERT INTO cron.job (jobname, schedule, command) VALUES ($1, $2, $3) RETURNING jobid $$;
CREATE FUNCTION cron.unschedule(text) RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN DELETE FROM cron.job WHERE jobname = $1; IF NOT FOUND THEN RAISE EXCEPTION 'could not find valid entry for job ''%''', $1; END IF; RETURN true; END $$;
CREATE FUNCTION cron.unschedule(bigint) RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN DELETE FROM cron.job WHERE jobid = $1; IF NOT FOUND THEN RAISE EXCEPTION 'could not find valid entry for job %', $1; END IF; RETURN true; END $$;
CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds integer DEFAULT 5000) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
CREATE FUNCTION net.http_get(url text, params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds integer DEFAULT 5000) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
CREATE PUBLICATION supabase_realtime;
`
// Supabase projects start with these two, in the `extensions` schema.
const PREINSTALLED = ["pgcrypto", "uuid-ossp"]
const SESSION = `SET search_path TO "$user", public, extensions;`

const EXTENSION = /\bCREATE\s+EXTENSION\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([\w-]+)"?[^;]*;/gi

/** Extension names a set of SQL texts creates. Pure. */
export const extensionsIn = (texts) => [...new Set(texts.flatMap((t) => [...t.matchAll(EXTENSION)].map((m) => m[1].toLowerCase())))]

/** The SQL without the CREATE EXTENSION lines PGlite can't run; line numbers stay the same. Pure. */
export function withoutExtensions(sql, missing) {
  return sql.replace(EXTENSION, (all, name) => (missing.has(name.toLowerCase()) ? all.replace(/[^\n]/g, " ") : all))
}

/** One hash per position: the state after the first n migrations. Pure. */
export function chain(migrations, seed = STAND_INS) {
  let h = createHash("sha256").update(seed).digest("hex")
  const out = [h.slice(0, 16)]
  for (const m of migrations) {
    h = createHash("sha256").update(h).update(m.name).update(m.skip ? "skipped" : m.sql).digest("hex")
    out.push(h.slice(0, 16))
  }
  return out
}

/** The project's migrations in order, with the reason of the skipped ones. */
export function readMigrations(project, cfg) {
  const dir = join(project, cfg.migrationsDir)
  const skip = cfg.lab?.skip ?? {}
  const names = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort() : []
  const unknown = Object.keys(skip).filter((f) => !names.includes(f))
  if (unknown.length) throw new Error(`db.lab.skip names files that don't exist: ${unknown.join(", ")}`)
  const bare = Object.keys(skip).filter((f) => !String(skip[f] ?? "").trim())
  if (bare.length) throw new Error(`db.lab.skip needs a reason for: ${bare.join(", ")}`)
  return names.map((name) => ({ name, sql: readFileSync(join(dir, name), "utf8"), skip: skip[name] ?? null }))
}

/** PGlite from the project's node_modules, or an error with the install command. */
export function loadPGlite(project) {
  const require = createRequire(join(project, "package.json"))
  let PGlite
  try {
    ;({ PGlite } = require(PACKAGE))
  } catch (e) {
    if (e.code !== "MODULE_NOT_FOUND") throw e
    throw new Error(`the database lab needs PGlite in this project: npm i -D ${PACKAGE}`)
  }
  const { version } = JSON.parse(readFileSync(join(packageDir(require), "package.json"), "utf8"))
  const extension = (name) => {
    const id = name.replaceAll("-", "_")
    for (const path of [`${PACKAGE}/contrib/${id}`, `${PACKAGE}/${id}`]) {
      try {
        return require(path)[id] ?? null
      } catch {
        /* not bundled: try the next place */
      }
    }
    return null
  }
  return { PGlite, version, extension }
}

function packageDir(require) {
  for (const base of require.resolve.paths(PACKAGE) ?? []) if (existsSync(join(base, PACKAGE, "package.json"))) return join(base, PACKAGE)
  throw new Error(`cannot find the folder of ${PACKAGE}`)
}

/** `file:line: message` of a PostgreSQL error raised by a whole file. Pure. */
export function sqlError(name, sql, e) {
  const at = Number(e.position) > 0 ? `:${sql.slice(0, Number(e.position)).split("\n").length}` : ""
  const where = e.where ? `\n  ${String(e.where).split("\n")[0]}` : ""
  return `${name}${at}: ${e.message}${where}${e.hint ? `\n  hint: ${e.hint}` : ""}`
}

export class Lab {
  constructor(project, { cfg = dbConfig(readProject(project)), engine = loadPGlite(project), log = () => {} } = {}) {
    this.project = project
    this.engine = engine
    this.log = log
    this.dir = join(project, STATE_DIR, "lab")
    this.migrations = readMigrations(project, cfg)
    const wanted = [...new Set([...PREINSTALLED, ...extensionsIn(this.migrations.map((m) => m.sql))])]
    this.extensions = {}
    this.missing = new Set()
    for (const name of wanted) {
      const ext = engine.extension(name)
      if (ext) this.extensions[name.replaceAll("-", "_")] = ext
      else this.missing.add(name)
    }
    this.seed = `${engine.version}\n${STAND_INS}`
  }

  path(hash) {
    return join(this.dir, `${hash}.tgz`)
  }

  async open(hash) {
    const options = { extensions: this.extensions }
    if (hash) options.loadDataDir = new Blob([readFileSync(this.path(hash))])
    const db = new this.engine.PGlite(options)
    if (!hash) {
      await db.exec(STAND_INS)
      for (const x of PREINSTALLED) if (!this.missing.has(x)) await db.exec(`CREATE EXTENSION IF NOT EXISTS "${x}" WITH SCHEMA extensions`)
    }
    await db.exec(SESSION)
    return db
  }

  /** Runs one SQL file; a failure becomes `file:line: message`. */
  async apply(db, name, sql) {
    const text = withoutExtensions(sql, this.missing)
    try {
      await db.exec(text)
    } catch (e) {
      throw new Error(sqlError(name, text, e))
    }
    await db.exec(SESSION) // a file may have changed the search_path
  }

  async save(db, hash) {
    mkdirSync(this.dir, { recursive: true })
    const blob = await db.dumpDataDir("gzip")
    const tmp = join(this.dir, `${hash}.${process.pid}.tmp`)
    writeFileSync(tmp, Buffer.from(await blob.arrayBuffer()))
    renameSync(tmp, this.path(hash)) // another session may be building the same one
    this.prune(MAX_SNAPSHOTS)
  }

  snapshots() {
    if (!existsSync(this.dir)) return []
    return readdirSync(this.dir)
      .filter((f) => f.endsWith(".tgz"))
      .map((f) => ({ path: join(this.dir, f), used: statSync(join(this.dir, f)).mtimeMs, size: statSync(join(this.dir, f)).size }))
      .sort((a, b) => b.used - a.used)
  }

  /** Deletes all but the `keep` last used snapshots, and leftovers of interrupted saves. */
  prune(keep) {
    const old = this.snapshots().slice(keep)
    for (const s of old) rmSync(s.path, { force: true })
    if (existsSync(this.dir))
      for (const f of readdirSync(this.dir).filter((f) => f.endsWith(".tmp")))
        if (Date.now() - statSync(join(this.dir, f)).mtimeMs > 3_600_000) rmSync(join(this.dir, f), { force: true })
    return old
  }

  /** A database with the first `count` migrations: the nearest snapshot plus what's missing. */
  async at(count = this.migrations.length) {
    const hashes = chain(this.migrations.slice(0, count), this.seed)
    let from = count
    while (from > 0 && !existsSync(this.path(hashes[from]))) from--
    let db
    if (from > 0) {
      try {
        db = await this.open(hashes[from])
        const now = new Date()
        utimesSync(this.path(hashes[from]), now, now)
      } catch {
        rmSync(this.path(hashes[from]), { force: true }) // unreadable: build again
        return this.at(count)
      }
    } else db = await this.open(null)
    const applied = []
    try {
      for (const m of this.migrations.slice(from, count)) {
        if (m.skip) continue
        await this.apply(db, m.name, m.sql)
        applied.push(m.name)
      }
      if (from < count) await this.save(db, hashes[count])
    } catch (e) {
      await db.close()
      throw e
    }
    return { db, hash: hashes[count], applied }
  }

  /** Position and text of a migration file: its place in the folder, or after all of them. */
  locate(file) {
    const name = basename(file)
    const i = this.migrations.findIndex((m) => m.name === name)
    const path = [resolve(file), resolve(this.project, file)].find((p) => existsSync(p) && statSync(p).isFile())
    if (path) return { name, sql: readFileSync(path, "utf8"), before: i === -1 ? this.migrations.length : i }
    if (i !== -1) return { name, sql: this.migrations[i].sql, before: i }
    throw new Error(`no such file: ${file}`)
  }

  notes() {
    const out = this.migrations.filter((m) => m.skip).map((m) => `skipped ${m.name}: ${m.skip}`)
    const missing = [...this.missing].filter((x) => !PREINSTALLED.includes(x))
    if (missing.length) out.push(`not in PGlite, left out: ${missing.join(", ")}`)
    return out
  }
}

export async function checkTwice(lab, file) {
  const { name, sql, before } = lab.locate(file)
  const { db } = await lab.at(before)
  try {
    for (const n of [1, 2]) {
      try {
        await lab.apply(db, name, sql)
      } catch (e) {
        return { ok: false, message: `✗ ${name}: run ${n} failed\n${e.message}` }
      }
    }
    return { ok: true, message: `✓ applied twice in the lab, after ${before} migration(s): ${name}` }
  } finally {
    await db.close()
  }
}

const OWN = (oid) => `NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = ${oid} AND d.deptype = 'e')`
const USER_SCHEMA = "n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg\\_%'"
const CATALOG = `
SELECT 'function' AS kind, n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS name, pg_get_functiondef(p.oid) AS def
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.prokind IN ('f','p') AND ${USER_SCHEMA} AND ${OWN("p.oid")}
UNION ALL SELECT 'grants', 'function ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', coalesce(p.proacl::text, 'default (PUBLIC may execute)')
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.prokind IN ('f','p') AND ${USER_SCHEMA} AND ${OWN("p.oid")}
UNION ALL SELECT CASE c.relkind WHEN 'v' THEN 'view' WHEN 'm' THEN 'view' ELSE 'table' END, n.nspname || '.' || c.relname,
    CASE WHEN c.relkind IN ('v','m') THEN pg_get_viewdef(c.oid) ELSE 'row security ' || c.relrowsecurity END
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r','p','v','m') AND ${USER_SCHEMA} AND ${OWN("c.oid")}
UNION ALL SELECT 'grants', 'table ' || n.nspname || '.' || c.relname, coalesce(c.relacl::text, 'default (owner only)')
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind IN ('r','p','v','m') AND ${USER_SCHEMA} AND ${OWN("c.oid")}
UNION ALL SELECT 'column', n.nspname || '.' || c.relname || '.' || a.attname,
    format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END || coalesce(' default ' || pg_get_expr(ad.adbin, ad.adrelid), '')
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace LEFT JOIN pg_attrdef ad ON ad.adrelid = c.oid AND ad.adnum = a.attnum
  WHERE a.attnum > 0 AND NOT a.attisdropped AND c.relkind IN ('r','p') AND ${USER_SCHEMA} AND ${OWN("c.oid")}
UNION ALL SELECT 'constraint', n.nspname || '.' || c.relname || '.' || k.conname, pg_get_constraintdef(k.oid)
  FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE k.contype <> 'n' AND ${USER_SCHEMA} AND ${OWN("c.oid")}
UNION ALL SELECT 'index', n.nspname || '.' || i.relname, pg_get_indexdef(i.oid)
  FROM pg_class i JOIN pg_index x ON x.indexrelid = i.oid JOIN pg_namespace n ON n.oid = i.relnamespace
  WHERE ${USER_SCHEMA} AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = i.oid)
UNION ALL SELECT 'trigger', n.nspname || '.' || c.relname || '.' || t.tgname, pg_get_triggerdef(t.oid)
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE NOT t.tgisinternal AND ${USER_SCHEMA}
UNION ALL SELECT 'policy', schemaname || '.' || tablename || '.' || policyname, concat_ws(' ', cmd, roles::text, qual, with_check) FROM pg_policies`

/** Added and removed line counts between two texts (as sets of lines with repeats). Pure. */
export function lineDelta(before, after) {
  const count = new Map()
  for (const l of before.split("\n")) count.set(l, (count.get(l) ?? 0) - 1)
  for (const l of after.split("\n")) count.set(l, (count.get(l) ?? 0) + 1)
  let added = 0
  let removed = 0
  for (const n of count.values()) n > 0 ? (added += n) : (removed -= n)
  return { added, removed }
}

/** What differs between two catalogs `[{ kind, name, def }]`, as printable lines. Pure. */
export function catalogDiff(before, after) {
  const key = (r) => `${r.kind}\0${r.name}`
  const old = new Map(before.map((r) => [key(r), r]))
  const now = new Map(after.map((r) => [key(r), r]))
  const out = []
  // Columns and constraints of a new or dropped table are part of that line.
  const parent = (r, other) => ["column", "constraint"].includes(r.kind) && !other.has(`table\0${r.name.split(".").slice(0, 2).join(".")}`)
  for (const r of after) {
    const was = old.get(key(r))
    if (!was) {
      if (!parent(r, old)) out.push(r.kind === "grants" ? `+ grants on ${r.name}: ${r.def}` : `+ ${r.kind} ${r.name}`)
    } else if (was.def !== r.def) {
      const d = lineDelta(was.def, r.def)
      out.push(["function", "view"].includes(r.kind) ? `~ ${r.kind} ${r.name} (+${d.added} −${d.removed} lines)` : `~ ${r.kind === "grants" ? "grants on" : r.kind} ${r.name}: ${was.def} → ${r.def}`)
    }
  }
  for (const r of before) if (!now.has(key(r)) && r.kind !== "grants" && !parent(r, now)) out.push(`- ${r.kind} ${r.name}`)
  return out
}

export async function diffFile(lab, file) {
  const { name, sql, before } = lab.locate(file)
  const { db } = await lab.at(before)
  try {
    const old = (await db.query(CATALOG)).rows
    await lab.apply(db, name, sql)
    return catalogDiff(old, (await db.query(CATALOG)).rows)
  } finally {
    await db.close()
  }
}

/** What a test file receives. `check` keeps going after a failure, so one run shows them all. */
export function testKit(lab, db, results) {
  const q = async (sql, params) => (await db.query(sql, params)).rows
  const one = async (sql, params) => (await q(sql, params))[0]
  return {
    db,
    q,
    one,
    val: async (sql, params) => Object.values((await one(sql, params)) ?? {})[0],
    apply: (file) => lab.apply(db, file, readFileSync(join(lab.project, file), "utf8")),
    equal: (actual, expected, message) => assert.deepEqual(actual, expected, message),
    /** The query must fail with an error that contains `text`. */
    fails: async (sql, params, text) => {
      let error = null
      try {
        await db.query(sql, params)
      } catch (e) {
        error = e
      }
      if (!error) throw new Error(`expected an error with "${text}", but the query succeeded`)
      if (!error.message.includes(text)) throw new Error(`expected an error with "${text}", got "${error.message}"`)
    },
    check: async (name, fn) => {
      try {
        await fn()
        results.push({ name, ok: true })
      } catch (e) {
        await db.exec("ROLLBACK") // in case the check left a transaction open
        const values = e.code === "ERR_ASSERTION" && "expected" in e ? `expected ${JSON.stringify(e.expected)}, got ${JSON.stringify(e.actual)}` : e.message
        results.push({ name, ok: false, message: values })
      }
    },
  }
}

/** The lab test files whose path contains one of `words` (all when none is given). */
export function testFilesFor(project, words) {
  const dir = join(project, TESTS_DIR)
  const all = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".lab.mjs")).sort().map((f) => join(dir, f)) : []
  if (!words.length) return all
  const files = all.filter((f) => words.some((w) => relative(project, f).includes(w) || resolve(w) === f))
  if (!files.length) throw new Error(`no lab test matches ${words.join(", ")} in ${TESTS_DIR}/`)
  return files
}

/** What the whole suite depends on: every migration and every file in tests/db/. */
export function suiteKey(lab) {
  const hash = createHash("sha256").update(chain(lab.migrations, lab.seed).at(-1))
  const dir = join(lab.project, TESTS_DIR)
  for (const f of readdirSync(dir, { recursive: true }).map(String).sort())
    if (statSync(join(dir, f)).isFile()) hash.update(`\0${f}\0`).update(readFileSync(join(dir, f)))
  return hash.digest("hex").slice(0, 16)
}

/** Runs the files one after another; returns the number of checks and the failed ones. */
export async function runTests(lab, files, log = console.log) {
  const failed = []
  let total = 0
  for (const file of files) {
    const started = Date.now()
    const results = []
    const { db } = await lab.at()
    try {
      const { default: run } = await import(pathToFileURL(file).href)
      if (typeof run !== "function") throw new Error("the file must export a default function: export default async ({ check, val, equal }) => { … }")
      await run(testKit(lab, db, results))
      if (!results.length) throw new Error("no checks ran (is a `check(…)` missing its await?)")
    } catch (e) {
      results.push({ name: "the file stopped", ok: false, message: e.message })
    } finally {
      await db.close()
    }
    const bad = results.filter((r) => !r.ok)
    total += results.length
    failed.push(...bad.map((r) => ({ file: relative(lab.project, file), name: r.name, message: r.message })))
    log(`${bad.length ? "✗" : "✓"} ${relative(lab.project, file)} — ${results.length - bad.length} of ${results.length} ok (${Date.now() - started} ms)`)
    for (const r of bad) log(`  ✗ ${r.name}\n    ${r.message.split("\n").join("\n    ")}`)
  }
  return { total, failed }
}

const mb = (n) => `${(n / 1e6).toFixed(1)} MB`

export async function main(argv) {
  const [cmd, ...args] = argv
  const project = findProjectDir() ?? process.cwd()
  if (!["build", "test", "migration", "diff", "gc"].includes(cmd) || (["migration", "diff"].includes(cmd) && !args.length)) {
    console.log("usage: db-lab.mjs build | test [words…] | migration <file> | diff <file> | gc")
    return 2
  }
  try {
    const lab = new Lab(project)
    if (cmd === "gc") {
      const old = lab.prune(1)
      console.log(`deleted ${old.length} snapshot(s), ${mb(old.reduce((n, s) => n + s.size, 0))}`)
      return 0
    }
    if (cmd === "build") {
      const started = Date.now()
      const { db, applied, hash } = await lab.at()
      await db.close()
      console.log(applied.length ? `✓ applied ${applied.length} migration(s) in ${((Date.now() - started) / 1000).toFixed(1)} s; snapshot ${hash}` : `✓ up to date: ${lab.migrations.length} migration(s), snapshot ${hash}`)
      for (const n of lab.notes()) console.log(`  ${n}`)
      console.log(`  ${LIMITS}`)
      return 0
    }
    if (cmd === "test") {
      const files = testFilesFor(project, args)
      if (!files.length) return console.log(`No lab tests yet: ${TESTS_DIR}/<capability>.lab.mjs`), 0
      const key = args.length ? null : suiteKey(lab) // before running: a file may change meanwhile
      const { total, failed } = await runTests(lab, files)
      if (key) {
        mkdirSync(lab.dir, { recursive: true })
        writeFileSync(join(project, LAST_RUN), JSON.stringify({ key, passed: !failed.length, total, failed }))
      }
      return failed.length ? 1 : 0
    }
    if (cmd === "migration") {
      const r = await checkTwice(lab, args[0])
      console.log(r.message)
      return r.ok ? 0 : 1
    }
    const lines = await diffFile(lab, args[0])
    console.log(lines.length ? lines.join("\n") : "No change in functions, tables, columns, constraints, indexes, triggers, policies or grants (rows aren't compared).")
    return 0
  } catch (e) {
    console.error(`db lab: ${e.message}`)
    return 1
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2)).then((code) => process.exit(code))
