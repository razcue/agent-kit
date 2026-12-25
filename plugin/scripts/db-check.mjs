#!/usr/bin/env node
// Database checks on real PostgreSQL, run only on the targets chosen at setup
// (agent-kit.json `db.targets`: local / dev / staging / test, URL in an env var), and
// the four-step production fix scaffold. Uses the local `psql`; never touches production.
//
//   node db-check.mjs targets                                  list the targets
//   node db-check.mjs migration <file> [--target <name>]       apply twice: is it idempotent?
//   node db-check.mjs run <file…> [--target <name>]            run files in order (e.g. seed purge seed)
//   node db-check.mjs applied                                  read-only SQL for the SQL Editor: missing migrations
//   node db-check.mjs prodfix new <slug>                       scripts/prod/<date>-<slug>/ (detect, simulate, apply, verify, report)
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { pathToFileURL } from "node:url"
import { hostOf } from "./browser-guard.mjs"
import { STATE_DIR, findProjectDir, readProject } from "./config.mjs"

export const KINDS = ["local", "dev", "staging", "test"]
export const DEFAULT_DB = { targets: [{ name: "local", kind: "local", urlEnv: "DATABASE_URL" }], migrationsDir: "supabase/migrations" }
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])

/** "local:local:LOCAL_DB_URL, dev:dev:DEV_DB_URL" → targets. Throws on a bad entry. Pure. */
export function parseTargets(text) {
  const out = []
  for (const entry of String(text ?? "").split(/[\s,]+/).filter(Boolean)) {
    const [name, kind, urlEnv] = entry.split(":")
    if (!name || !kind || !urlEnv) throw new Error(`--db-target "${entry}": use name:kind:ENV_VAR, e.g. local:local:DATABASE_URL`)
    if (!/^[a-z][\w-]*$/i.test(name)) throw new Error(`--db-target "${entry}": the name is letters, digits, - and _`)
    if (!KINDS.includes(kind)) throw new Error(`--db-target "${entry}": kind must be local, dev, staging or test`)
    if (!/^[A-Z_][A-Z0-9_]*$/.test(urlEnv)) throw new Error(`--db-target "${entry}": the env var name is UPPER_CASE (it holds the URL; the URL itself is never stored)`)
    if (out.some((t) => t.name === name)) throw new Error(`--db-target: "${name}" given twice`)
    out.push({ name, kind, urlEnv })
  }
  return out
}

/** The project's db settings with defaults. */
export const dbConfig = (project) => ({ ...DEFAULT_DB, ...(project?.db ?? {}) })

/** The only target, or the named one. */
export function pickTarget(targets, name) {
  if (!targets?.length) throw new Error("no database targets: set them with `agent-kit init --db-target name:kind:ENV_VAR`")
  if (name) {
    const t = targets.find((x) => x.name === name)
    if (!t) throw new Error(`no target "${name}" (targets: ${targets.map((x) => x.name).join(", ")})`)
    return t
  }
  if (targets.length > 1) throw new Error(`several targets: ${targets.map((x) => x.name).join(", ")}; pass --target`)
  return targets[0]
}

export function targetUrl(target, env = process.env) {
  const url = env[target.urlEnv]
  if (!url) throw new Error(`${target.urlEnv} is not set (the URL of target "${target.name}")`)
  return url
}

/** Connection settings for psql from a URL, so the password never appears on a command line. Pure. */
export function pgEnv(url) {
  const u = new URL(url)
  const env = {
    PGHOST: decodeURIComponent(u.hostname.replace(/^\[|\]$/g, "")),
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, "")) || "postgres",
  }
  const ssl = u.searchParams.get("sslmode")
  if (ssl) env.PGSSLMODE = ssl
  return Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ""))
}

/** Host rules, checked before connecting: forbidden hosts, and a local target must be local. Pure. */
function hostGuard(target, url, forbidden = []) {
  const host = hostOf(url)
  const banned = forbidden.map(hostOf).filter(Boolean).find((f) => host === f || host?.endsWith(`.${f}`))
  if (banned) return `refused: ${host} is a forbidden host (qa.forbiddenHosts)`
  if (target.kind === "local" && !LOCAL_HOSTS.has(host)) return `refused: ${host} is not a local host, but target "${target.name}" is local`
  return null
}

/** The database's `_env` value (null = no row or no table) must not be production and must match the kind. Pure. */
function envGuard(target, envName) {
  if (envName === "production") return "refused: _env is production"
  if (target.kind === "local") return null
  if (!envName) return `refused: no _env row on a ${target.kind} target (run env.sql there first)`
  if (envName !== target.kind) return `refused: _env is ${envName}, target is ${target.kind}`
  return null
}

/** Why a target must not be used, or null. `envName`: the database's `_env` value (null = none). Pure. */
export const guardTarget = (target, url, envName, forbidden = []) => hostGuard(target, url, forbidden) ?? envGuard(target, envName)

/** Real psql: connection through PG* variables, no ~/.psqlrc, quiet. */
export function runPsql(url, args) {
  const r = spawnSync("psql", ["-X", "-q", ...args], { encoding: "utf8", env: { ...process.env, ...pgEnv(url) } })
  if (r.error) return { status: 127, stdout: "", stderr: `psql not found: ${r.error.message}` }
  return { status: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.stderr ?? "" }
}

const errorText = (r) => (r.stderr || r.stdout).trim().split("\n").slice(0, 6).join("\n")

/** Host rules first (no connection), then the `_env` query; a reason to stop, or null. */
function preflightTarget({ target, url, psql, forbidden }) {
  const early = hostGuard(target, url, forbidden)
  if (early) return early
  const r = psql(url, ["-tA", "-c", "SELECT name FROM public._env"])
  return envGuard(target, r.status === 0 ? r.stdout.trim() || null : null)
}

const runFile = (psql, url, file) => psql(url, ["-v", "ON_ERROR_STOP=1", "-f", file])

/** Apply a migration twice: both runs must succeed. */
export function checkMigration(file, ctx) {
  const stop = preflightTarget(ctx)
  if (stop) return { ok: false, message: stop }
  for (const n of [1, 2]) {
    const r = runFile(ctx.psql, ctx.url, file)
    if (r.status !== 0) return { ok: false, message: `✗ ${basename(file)}: run ${n} failed on ${ctx.target.name}\n${errorText(r)}` }
  }
  return { ok: true, message: `✓ applied twice on ${ctx.target.name}: ${basename(file)} is idempotent` }
}

/** Run files in order; stop at the first failure. */
export function runSequence(files, ctx) {
  const stop = preflightTarget(ctx)
  if (stop) return { ok: false, message: stop }
  const lines = []
  for (const f of files) {
    const r = runFile(ctx.psql, ctx.url, f)
    if (r.status !== 0) return { ok: false, message: [...lines, `✗ ${basename(f)}\n${errorText(r)}`].join("\n") }
    lines.push(`✓ ${basename(f)}`)
  }
  return { ok: true, message: lines.join("\n") }
}

/** Id of a list of migration files, so a pasted result is matched with the list it compared. */
export const listId = (files) => createHash("sha256").update(files.join("\n")).digest("hex").slice(0, 12)
export const listFile = (project, id) => join(project, STATE_DIR, "applied", `${id}.json`)

/**
 * Read-only query: the migration files missing in `_migrations`, in one row, so an
 * SQL editor's row limit can't cut the list. `release.mjs record` reads the result. Pure.
 */
export function appliedSql(files, dir) {
  const rows = files.map((f) => `  ('${f.replaceAll("'", "''")}')`).join(",\n")
  return `-- Read-only: which migrations in ${dir}/ are recorded in public._migrations.
-- Run it in the SQL Editor of the environment to check, then paste the whole result back.
SELECT jsonb_build_object(
         'list', '${listId(files)}',
         'total', count(f.filename),
         'missing', coalesce(jsonb_agg(f.filename ORDER BY f.filename) FILTER (WHERE f.filename IS NOT NULL AND m.filename IS NULL), '[]')
       ) AS applied
FROM (VALUES
${rows || "  (NULL::text)"}
) AS f(filename)
LEFT JOIN public._migrations m ON m.filename = f.filename;
`
}

const head = (step, slug, what, reads, writes) => `-- ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
-- @name: ${step}
-- @summary: ${slug} — ${what}
-- @usage: paste into the SQL Editor of the affected environment, then paste the result back
-- @tags: [prod]
-- @reads ${reads}
-- @writes ${writes}
-- ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`

/** The four scripts and the report of a production fix. Pure. */
export function prodfixFiles(slug, date) {
  return {
    "1-detect.sql": `${head("1-detect", slug, "what is wrong, where and how much", "<tables>", "nothing (read-only)")}
-- 1. The affected rows, with what the user needs to recognise them (codes, dates, amounts).
SELECT 1 AS todo;  -- replace

-- 2. Snapshot: the counts / sums the fix depends on. 3-apply.sql refuses if they change.
SELECT 0 AS rows_to_fix;  -- e.g. count(*), sum(amount) over the rows above
`,
    "2-simulate.sql": `${head("2-simulate", slug, "dry run — the fix applied, the result reported, then aborted", "<tables>", "nothing (the transaction is aborted)")}
BEGIN;

-- The fix: the same statements as in 3-apply.sql.

-- Report what the fix would leave, then abort so nothing changes.
DO $$
DECLARE report text;
BEGIN
  SELECT format('rows still wrong: %s', 0) INTO report;  -- replace with the 1-detect query on the new state
  RAISE EXCEPTION 'SIMULATION, nothing changed. %', report;
END $$;

ROLLBACK;
`,
    "3-apply.sql": `${head("3-apply", slug, "the fix, only if the data still matches the detect snapshot", "<tables>", "<tables / columns changed>")}
BEGIN;

-- Guard: the snapshot from 1-detect.sql (paste its values below).
DO $$
BEGIN
  IF (SELECT 0) <> 0 THEN  -- replace: (snapshot query) <> <value from 1-detect>
    RAISE EXCEPTION 'Data changed since detect: re-run 1-detect.sql and 2-simulate.sql';
  END IF;
END $$;

-- The fix (identical to 2-simulate.sql).

COMMIT;
`,
    "4-verify.sql": `${head("4-verify", slug, "the problem is gone and nothing else moved", "<tables>", "nothing (read-only)")}
-- 1. The 1-detect query again: expect no rows to fix.
SELECT 0 AS rows_to_fix;  -- replace

-- 2. What must not have changed (totals, other environments' rows).
SELECT 1 AS todo;  -- replace
`,
    "README.md": `# Production fix — ${slug} (${date})

| Step | Script | Result (pasted by the user) |
|---|---|---|
| Detect | \`1-detect.sql\` | |
| Dry run | \`2-simulate.sql\` | |
| Apply | \`3-apply.sql\` | |
| Verify | \`4-verify.sql\` | |

## Problem
What the user saw, where, since when.

## Cause
Why it happened (code, migration, operation).

## Fix
What the scripts change, and the code or migration that prevents it from happening again.

## Follow-up
Anything left for the user or the team.
`,
  }
}

/** Create scripts/prod/<date>-<slug>/; never overwrites. Returns the folder (relative). */
export function prodfixNew(project, slug, date = new Date().toISOString().slice(0, 10)) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug ?? "")) throw new Error("prodfix new <slug>: lower-case words with -")
  const rel = `scripts/prod/${date}-${slug}`
  const dir = join(project, rel)
  if (existsSync(dir)) throw new Error(`${rel} already exists`)
  mkdirSync(dir, { recursive: true })
  for (const [name, text] of Object.entries(prodfixFiles(slug, date))) writeFileSync(join(dir, name), text)
  return rel
}

export function main(argv) {
  const [cmd, ...rest] = argv
  if (cmd === "lab") return import("./db-lab.mjs").then((m) => m.main(rest))
  const project = findProjectDir() ?? process.cwd()
  const cfg = readProject(project)
  const db = dbConfig(cfg)
  const t = rest.indexOf("--target")
  const name = t !== -1 ? rest[t + 1] : undefined
  const files = rest.filter((a, i) => !a.startsWith("--") && rest[i - 1] !== "--target")
  try {
    if (cmd === "targets") {
      for (const x of db.targets) console.log(`${x.name} — ${x.kind}, URL in ${x.urlEnv}${process.env[x.urlEnv] ? "" : " (not set)"}`)
      return 0
    }
    if (cmd === "applied") {
      const dir = join(project, db.migrationsDir)
      const sql = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort() : []
      if (sql.length) {
        // The list compared, so `release.mjs record` can match the result later.
        mkdirSync(join(project, STATE_DIR, "applied"), { recursive: true })
        writeFileSync(listFile(project, listId(sql)), JSON.stringify(sql))
      }
      process.stdout.write(appliedSql(sql, db.migrationsDir))
      return 0
    }
    if (cmd === "prodfix" && rest[0] === "new") {
      console.log(`created ${prodfixNew(project, rest[1])}/ (1-detect, 2-simulate, 3-apply, 4-verify, README)`)
      return 0
    }
    if (cmd === "migration" || cmd === "run") {
      if (!files.length) throw new Error(`${cmd}: name the SQL file(s)`)
      const target = pickTarget(db.targets, name)
      const ctx = { target, url: targetUrl(target), psql: runPsql, forbidden: cfg?.qa?.forbiddenHosts ?? [] }
      const r = cmd === "migration" ? checkMigration(files[0], ctx) : runSequence(files, ctx)
      console.log(r.message)
      return r.ok ? 0 : 1
    }
  } catch (e) {
    console.error(e.message)
    return 1
  }
  console.log("usage: db-check.mjs targets | migration <file> [--target n] | run <file…> [--target n] | applied | prodfix new <slug> | lab …")
  return 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) Promise.resolve(main(process.argv.slice(2))).then((code) => process.exit(code))
