#!/usr/bin/env node
// What production has and the ordered steps to bring it up to date: migrations,
// code, `after-code` migrations, production fixes. The ledger is work/releases.json.
// Read-only git; never connects to a database: the user runs every step.
//
//   node release.mjs plan [env]                       steps still missing, and what must not run yet
//   node release.mjs record <env> <file | ->          the pasted result of `db-check.mjs applied`
//   node release.mjs mark <env> <item…>               migration, scripts/prod/<fix> or `code`, by hand
//   node release.mjs order <migration> after-code     place of a committed migration (or before-code)
//   node release.mjs message [range | N]              commits, migrations, variables and fixes of a range
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { pathToFileURL } from "node:url"
import { addedLines, baseBranch, fetchAgeDays, tryGit } from "./changes.mjs"
import { findProjectDir, readProject } from "./config.mjs"
import { dbConfig, listFile, listId } from "./db-check.mjs"
import { isLabTest, isTest } from "./tdd.mjs"

export const LEDGER = "work/releases.json"
export const CODE = "code"
const FIXES = "scripts/prod"
const ORDERS = ["before-code", "after-code"]
const today = () => new Date().toISOString().slice(0, 10)
const list = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : [])

// ── ledger ───────────────────────────────────────────────────────────────
export function readLedger(project) {
  const file = join(project, LEDGER)
  if (!existsSync(file)) return { envs: {}, order: {} }
  try {
    const { envs = {}, order = {} } = JSON.parse(readFileSync(file, "utf8"))
    return { envs, order }
  } catch (e) {
    throw new Error(`${LEDGER} is not valid JSON: ${e.message}`)
  }
}

function writeLedger(project, ledger) {
  mkdirSync(join(project, "work"), { recursive: true })
  writeFileSync(join(project, LEDGER), `${JSON.stringify(ledger, null, 2)}\n`)
}

const envOf = (ledger, name) => {
  if (!/^[a-z][\w-]*$/i.test(name ?? "")) throw new Error("name the environment, e.g. prod")
  return { recorded: null, migrations: [], marked: {}, ...ledger.envs[name] }
}

// ── the `db applied` result ──────────────────────────────────────────────
/** The `{ list, total, missing }` object inside pasted text, however the editor wrapped it. Pure. */
export function parseApplied(text) {
  const found = []
  const visit = (v) => {
    if (typeof v === "string" && /^\s*\{/.test(v)) {
      try {
        visit(JSON.parse(v))
      } catch {
        /* an ordinary string */
      }
    } else if (Array.isArray(v)) v.forEach(visit)
    else if (v && typeof v === "object") {
      if (typeof v.list === "string" && Number.isInteger(v.total) && Array.isArray(v.missing) && v.missing.every((m) => typeof m === "string")) found.push(v)
      else Object.values(v).forEach(visit)
    }
  }
  const start = text.search(/[[{]/)
  const end = Math.max(text.lastIndexOf("]"), text.lastIndexOf("}"))
  if (start !== -1) {
    try {
      visit(JSON.parse(text.slice(start, end + 1)))
    } catch {
      /* not JSON */
    }
  }
  if (found.length !== 1) throw new Error("this is not the result of `agent-kit db applied` (one JSON row with list, total and missing)")
  return found[0]
}

export function recordApplied(project, env, text, date = today()) {
  const result = parseApplied(text)
  const now = migrationFiles(project)
  const saved = /^[0-9a-f]{12}$/.test(result.list) ? listFile(project, result.list) : ""
  const compared = listId(now) === result.list ? now : existsSync(saved) ? JSON.parse(readFileSync(saved, "utf8")) : null
  if (!compared) throw new Error("the migrations changed since that query was made: run `agent-kit db applied` again")
  const strangers = result.missing.filter((m) => !compared.includes(m))
  if (compared.length !== result.total || strangers.length) throw new Error("the result doesn't match the list it names: copy the whole cell and try again")
  const ledger = readLedger(project)
  const e = envOf(ledger, env)
  const missing = new Set(result.missing)
  const contradicted = Object.keys(e.marked).filter((m) => missing.has(m))
  // The query is the truth about every migration it compared.
  const marked = Object.fromEntries(Object.entries(e.marked).filter(([m]) => !compared.includes(m)))
  ledger.envs[env] = { recorded: date, migrations: compared.filter((m) => !missing.has(m)), marked }
  writeLedger(project, ledger)
  return { applied: compared.length - missing.size, missing: missing.size, contradicted }
}

// ── items ────────────────────────────────────────────────────────────────
const migrationsDir = (project) => dbConfig(readProject(project)).migrationsDir
export const migrationFiles = (project) => list(join(project, migrationsDir(project))).filter((f) => f.endsWith(".sql"))

/** `-- @deploy: after-code` and `-- @requires: a, b` in the first 40 lines. Pure. */
export function deployHeader(sql) {
  const top = sql.split("\n").slice(0, 40).join("\n")
  const value = (tag) => top.match(new RegExp(`^--\\s*@${tag}\\b:?[ \\t]*(.+?)\\s*$`, "m"))?.[1] ?? null
  return { deploy: value("deploy"), requires: (value("requires") ?? "").split(/[\s,]+/).filter(Boolean) }
}

/** Was the fix applied in production, by its report's "Apply" row? true, false, or "unclear". Pure. */
export function fixApplied(readme) {
  const row = readme.split("\n").find((l) => /^\|\s*(apply|aplicar)\b/i.test(l))
  const result = row?.split("|").slice(3, -1).join("|").trim() ?? ""
  if (/^[—–-]*$/.test(result)) return false
  if (/\b(prod\w*|aplicado|applied|not needed)\b/i.test(result) && !/\bstopped by the guard\b/i.test(result)) return true
  return /\b(dev|staging|simula\w*|guard|false)\b/i.test(result) ? "unclear" : true
}

const checkOrder = (value, where) => {
  if (value && !ORDERS.includes(value)) throw new Error(`${where}: @deploy is before-code or after-code, not "${value}"`)
  return value
}

export function collectItems(project, ledger = readLedger(project)) {
  const dir = migrationsDir(project)
  const items = migrationFiles(project).map((name) => {
    const h = deployHeader(readFileSync(join(project, dir, name), "utf8"))
    return { id: name, kind: "migration", path: `${dir}/${name}`, deploy: ledger.order[name] ?? checkOrder(h.deploy, name) ?? "before-code", requires: h.requires }
  })
  for (const fix of list(join(project, FIXES))) {
    const path = `${FIXES}/${fix}`
    const apply = join(project, path, "3-apply.sql")
    if (!existsSync(apply)) continue // detect-only: nothing to run
    const h = deployHeader(readFileSync(apply, "utf8"))
    const readme = join(project, path, "README.md")
    items.push({ id: path, kind: "fix", path, deploy: checkOrder(h.deploy, path) ?? "after-code", requires: h.requires, report: existsSync(readme) ? fixApplied(readFileSync(readme, "utf8")) : false })
  }
  return items
}

/** The item a reference names: a file name, its number or stem, a fix folder, or `code`. */
export function resolveItem(ref, items) {
  if (ref === CODE) return CODE
  const clean = ref.replace(/\/+$/, "")
  const exact = items.filter((i) => i.id === clean || i.path === clean || basename(i.path) === clean || i.id === `${clean}.sql`)
  const hits = exact.length ? exact : items.filter((i) => basename(i.path).startsWith(`${clean}_`))
  if (hits.length === 1) return hits[0].id
  throw new Error(hits.length ? `"${ref}" matches ${hits.map((i) => i.id).join(", ")}` : `no migration or production fix "${ref}"`)
}

// ── plan ─────────────────────────────────────────────────────────────────
const RANK = { "migration before-code": 0, code: 1, "migration after-code": 2, "fix before-code": 0, "fix after-code": 3 }

/**
 * Pending items in the order to run them, and why some must wait. Pure.
 * @param pending items not yet in the environment; `codePending`: commits not deployed
 * @returns {{ steps: object[], blocked: { id, waits: string[] }[] }}
 */
export function planSteps(pending, codePending) {
  const items = codePending ? [...pending, { id: CODE, kind: CODE, requires: [] }] : pending
  const ids = new Set(items.map((i) => i.id))
  const rank = (i) => (i.kind === CODE ? RANK.code : RANK[`${i.kind} ${i.deploy}`])
  const explicit = new Map(items.map((i) => [i.id, i.requires.filter((r) => ids.has(r))]))
  const needs = new Map(
    items.map((i) => {
      const own = new Set(explicit.get(i.id))
      if (i.kind === CODE) for (const x of items) if (x.kind === "migration" && x.deploy === "before-code") own.add(x.id)
      if (i.deploy === "after-code" && ids.has(CODE)) own.add(CODE)
      return [i.id, own]
    }),
  )
  // An explicit `@requires` wins over the default place: what a before-code item needs can't wait for the code.
  const early = (id, seen = new Set()) => {
    if (seen.has(id)) return
    seen.add(id)
    for (const r of explicit.get(id) ?? []) {
      const item = items.find((i) => i.id === r)
      if (item.kind === "fix") needs.get(r).delete(CODE)
      early(r, seen)
    }
  }
  for (const i of items) if (i.deploy === "before-code") early(i.id)

  const steps = []
  const done = new Set()
  while (steps.length < items.length) {
    const ready = items.filter((i) => !done.has(i.id) && [...needs.get(i.id)].every((n) => done.has(n)))
    if (!ready.length) throw new Error(`these require each other: ${cycle(items.filter((i) => !done.has(i.id)).map((i) => i.id), needs).join(" → ")}`)
    ready.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
    steps.push(ready[0])
    done.add(ready[0].id)
  }
  const blocked = steps
    .filter((i) => i.kind !== CODE)
    .map((i) => ({ id: i.id, waits: [...needs.get(i.id)] }))
    .filter((b) => b.waits.length)
  return { steps, blocked }
}

function cycle(left, needs) {
  const path = []
  let at = left[0]
  while (!path.includes(at)) {
    path.push(at)
    at = [...needs.get(at)].find((n) => left.includes(n))
  }
  return [...path.slice(path.indexOf(at)), at]
}

const revs = (project, args) => (tryGit(project, ["log", "--format=%h %s", "--no-merges", ...args]) ?? "").split("\n").filter(Boolean)
const remoteMain = (project) => {
  const base = baseBranch(project)
  return [`origin/${base}`, base].find((r) => tryGit(project, ["rev-parse", "--verify", "-q", `${r}^{commit}`])) ?? null
}

/** Commits and what they add between two commits. */
export function rangeFacts(project, from, to = "HEAD", exclude = []) {
  const dir = migrationsDir(project)
  const added = (tryGit(project, ["diff", "--name-only", "--diff-filter=A", "--relative", from, to]) ?? "").split("\n").filter(Boolean)
  const fixes = [...new Set(added.map((f) => f.match(/^scripts\/prod\/([^/]+)\//)?.[0].slice(0, -1)).filter(Boolean))]
  const names = new Set()
  for (const [file, lines] of addedLines(tryGit(project, ["diff", "-U0", "--no-color", "--no-ext-diff", from, to]) ?? "")) {
    if (/(^|\/)(node_modules|work|docs)\//.test(file) || /\.md$/.test(file) || isTest(file) || isLabTest(file)) continue
    for (const { text } of lines) {
      for (const [, n] of text.matchAll(/process\.env\.([A-Z0-9_]+)/g)) names.add(n)
      if (/(^|\/)\.env\.example$/.test(file) && /^[A-Z0-9_]+=/.test(text)) names.add(text.split("=")[0])
    }
  }
  const variables = [...names].filter((n) => !tryGit(project, ["grep", "-l", "-w", "-F", "-e", n, from, "--", ".", ":!*.md"])).sort()
  return { commits: revs(project, [to, `^${from}`, ...exclude]), migrations: added.filter((f) => f.startsWith(`${dir}/`) && f.endsWith(".sql")).map((f) => basename(f)), fixes, variables }
}

const OLD_FIX_DAYS = 14
/** Is `scripts/prod/<YYYY-MM-DD>-…` older than two weeks? It may no longer be wanted. Pure. */
export function isOldFix(id, now = Date.now()) {
  const at = Date.parse(id.match(/\/(\d{4}-\d\d-\d\d)-/)?.[1] ?? "")
  return now - at > OLD_FIX_DAYS * 86_400_000
}

/** Everything the plan prints. */
export function buildPlan(project, env = "prod") {
  const ledger = readLedger(project)
  const e = envOf(ledger, env)
  if (!e.recorded && !Object.keys(e.marked).length) return { env, recorded: null }
  const items = collectItems(project, ledger)
  const has = new Set([...e.migrations, ...Object.keys(e.marked)])
  const byReport = items.filter((i) => i.kind === "fix" && i.report === true && !has.has(i.id))
  for (const i of byReport) has.add(i.id)
  for (const i of items) i.requires = i.requires.map((r) => resolveItem(r, items))
  const pending = items.filter((i) => !has.has(i.id))
  const main = remoteMain(project)
  const deployed = e.marked[CODE]?.commit
  const exclude = deployed && tryGit(project, ["cat-file", "-t", deployed]) ? [`^${deployed}`] : []
  const code = main ? rangeFacts(project, main, "HEAD", exclude) : { commits: [], variables: [] }
  return {
    env,
    recorded: e.recorded,
    marked: Object.keys(e.marked).filter((m) => m !== CODE),
    byReport,
    unclear: pending.filter((i) => i.report === "unclear").map((i) => i.id),
    oldFixes: pending.filter((i) => i.kind === "fix" && i.report === false && isOldFix(i.id)).map((i) => i.id),
    main,
    fetchAge: fetchAgeDays(project, baseBranch(project)),
    code,
    ...planSteps(pending, code.commits.length > 0),
  }
}

const HOW = (env) => `1. \`agent-kit db applied\` prints a read-only query. Run it in the SQL Editor of ${env} and copy the result.
2. Save it to a file and run \`agent-kit release record ${env} <file>\`.`

export function renderPlan(p) {
  if (!p.recorded && !p.steps) return `# Release plan — ${p.env}\n\nNothing is recorded for ${p.env} yet, so what it already has is unknown.\n${HOW(p.env)}`
  const out = [`# Release plan — ${p.env}`, "", p.recorded ? `Migrations of ${p.env} recorded on ${p.recorded}.` : `Nothing recorded from the database of ${p.env}: only marks made by hand.`]
  if (p.marked.length) out.push(`Marked by hand since: ${p.marked.map((m) => `\`${m}\``).join(", ")}.`)
  if (p.byReport.length) out.push(`${p.byReport.length} production fix(es) count as applied because their README says so.`)
  if (!p.main) out.push("No main branch found in git, so the code isn't compared.")
  if (p.fetchAge > 1) out.push(`⚠ The last \`git fetch\` was ${p.fetchAge} days ago: \`${p.main}\` may be older than what is deployed.`)
  if (!p.steps.length) return [...out, "", `Nothing pending: ${p.env} is up to date.`].join("\n")
  out.push("", "## Steps, in order")
  p.steps.forEach((s, n) => {
    if (s.kind !== CODE) out.push(`${n + 1}. ${s.kind === "fix" ? "production fix" : "migration"} \`${s.path}\`${s.kind === "migration" && s.deploy === "after-code" ? " (after the code)" : ""}`)
    else out.push(`${n + 1}. **code**: ${p.code.commits.length} commit(s) not in \`${p.main}\`${p.code.variables.length ? `; set first: ${p.code.variables.map((v) => `\`${v}\``).join(", ")}` : ""}`)
  })
  if (p.blocked.length) {
    out.push("", "## Do not run yet")
    for (const b of p.blocked) out.push(`- \`${b.id}\` — waits for ${b.waits.map((w) => (w === CODE ? "the code" : `\`${w}\``)).join(", ")}`)
  }
  if (p.oldFixes.length)
    out.push("", `⚠ Written over ${OLD_FIX_DAYS} days ago and never reported as applied: ${p.oldFixes.map((f) => `\`${f}\``).join(", ")}. Confirm each one is still wanted before running it; if not, write "not needed" in its README's Apply row.`)
  for (const id of p.unclear) out.push("", `⚠ \`${id}\`: its report doesn't say clearly that it was applied. If it was: \`agent-kit release mark ${p.env} ${id}\`.`)
  return out.join("\n")
}

export function markItems(project, env, refs, date = today()) {
  if (!refs.length) throw new Error("mark: name the migrations, scripts/prod/<fix> folders or `code`")
  const ledger = readLedger(project)
  const e = envOf(ledger, env)
  const items = collectItems(project, ledger)
  const ids = refs.map((r) => resolveItem(r, items)) // all of them exist, or nothing is written
  for (const id of ids) {
    if (id === CODE) e.marked[CODE] = { by: "hand", at: date, commit: tryGit(project, ["rev-parse", "HEAD"]) }
    else if (!e.migrations.includes(id)) e.marked[id] = { by: "hand", at: date }
  }
  ledger.envs[env] = e
  writeLedger(project, ledger)
  return ids
}

export function setOrder(project, ref, place) {
  if (!ORDERS.includes(place)) throw new Error("order: use after-code or before-code")
  const ledger = readLedger(project)
  const items = collectItems(project, ledger).filter((i) => i.kind === "migration")
  const id = resolveItem(ref, items)
  if (id === CODE) throw new Error("order: name a migration")
  ledger.order[id] = place
  writeLedger(project, ledger)
  return id
}

export function message(project, range) {
  let from = remoteMain(project)
  let to = "HEAD"
  if (/^\d+$/.test(range ?? "")) from = `HEAD~${range}`
  else if (range) [from, to] = range.split(/\.{2,3}/)
  const commit = (r) => (r && !r.startsWith("-") ? tryGit(project, ["rev-parse", "--verify", "-q", `${r}^{commit}`]) : null)
  if (!commit(from) || !commit(to || "HEAD")) throw new Error(`no such range: ${range ?? "origin/<main>..HEAD"}`)
  const f = rangeFacts(project, commit(from), commit(to || "HEAD"))
  const section = (title, rows) => (rows.length ? ["", `## ${title}`, ...rows.map((r) => `- ${r}`)] : [])
  return [`# ${range && !/^\d+$/.test(range) ? range : `${from}..HEAD`}`, ...section("Commits", f.commits), ...section("Migrations", f.migrations), ...section("New environment variables", f.variables), ...section("Production fixes", f.fixes)].join("\n")
}

export function main(argv) {
  const [cmd, ...args] = argv
  const project = findProjectDir() ?? process.cwd()
  try {
    if (cmd === "plan") return console.log(renderPlan(buildPlan(project, args[0]))), 0
    if (cmd === "message") return console.log(message(project, args[0])), 0
    if (cmd === "mark" && args.length) return console.log(`marked by hand in ${args[0]}: ${markItems(project, args[0], args.slice(1)).join(", ")}`), 0
    if (cmd === "order" && args.length === 2) return console.log(`${setOrder(project, args[0], args[1])}: ${args[1]}`), 0
    if (cmd === "record" && args.length === 2) {
      const r = recordApplied(project, args[0], readFileSync(args[1] === "-" ? 0 : args[1], "utf8"))
      console.log(`recorded ${args[0]}: ${r.applied} migration(s) applied, ${r.missing} missing`)
      for (const m of r.contradicted) console.log(`⚠ ${m} was marked by hand, but the database doesn't have it`)
      return 0
    }
  } catch (e) {
    console.error(`release: ${e.message}`)
    return 1
  }
  console.log("usage: release.mjs plan [env] | record <env> <file | -> | mark <env> <item…> | order <migration> after-code|before-code | message [range | N]")
  return 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exit(main(process.argv.slice(2)))
