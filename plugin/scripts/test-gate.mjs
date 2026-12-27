#!/usr/bin/env node
// Do the uncommitted changes bring their tests? Used by preflight.mjs. Compared with the
// last commit, not with the main branch: work already committed is never reported.
// Reads git and the project; only `.agent-kit/` is written (by the database lab).
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync, rmSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { collectChanges, tryGit } from "./changes.mjs"
import { dbConfig } from "./db-check.mjs"
import { LAST_RUN, Lab, TESTS_DIR, suiteKey, testFilesFor } from "./db-lab.mjs"
import { readJson, readProject } from "./config.mjs"
import { commitTimes, fileOwners, itemName, itemOfPath, readRecord } from "./files.mjs"
import { listChanges, livingSpecs, parseSpec, scenarioChecks, testFiles, traceScenarios } from "./specs.mjs"
import { isLabTest, isTest } from "./tdd.mjs"

const LAB_TIMEOUT_MS = 10 * 60 * 1000
const MAX_FAILURES = 20
const MAX_IDS = 20

// ── scenarios ────────────────────────────────────────────────────────────
const squash = (text) => text.replace(/\s+/g, " ").trim()
/** Scenario id → its steps, without the title, the tag or line breaks. */
const stepsById = (text) =>
  new Map(text ? parseSpec(text).requirements.flatMap((r) => r.scenarios.filter((s) => s.req).map((s) => [s.id, squash(s.text.split("\n").slice(1).join(" "))])) : [])

/** Scenarios added, or whose steps changed, between two texts of a living spec. Pure. */
export function changedScenarios(before, after) {
  const old = stepsById(before)
  return [...stepsById(after)].filter(([id, steps]) => old.get(id) !== steps).map(([id]) => ({ id, isNew: !old.has(id) }))
}

// ── tests ────────────────────────────────────────────────────────────────
const STARTS = /^\s*(?:await\s+)?(?:check|test|it|describe|suite)\b[\w.]*\s*\(/
const indent = (line) => line.match(/^\s*/)[0].length

/** The lines of each test that names the id: from its call to its closing line or the next test. Pure. */
export function testBlocks(text, id) {
  const lines = text.split("\n")
  const names = new RegExp(`(?<![\\w.])${id.replaceAll(".", "\\.")}(?!\\d)`)
  const blocks = []
  let last = -1
  lines.forEach((line, i) => {
    if (i <= last || !names.test(line)) return
    let start = i
    // the name may be one or two lines below `check(`
    if (!STARTS.test(line)) for (const j of [i - 1, i - 2]) if (j > last && STARTS.test(lines[j] ?? "") && indent(lines[j]) < indent(line)) { start = j; break }
    const depth = indent(lines[start])
    let end = i + 1
    while (end < lines.length && !(lines[end].trim() && indent(lines[end]) <= depth)) end++
    // the closing line is part of the test; any other line at that depth is what follows
    if (/^\s*[)\]}]/.test(lines[end] ?? "")) end++
    last = end - 1
    blocks.push(squash(lines.slice(start, end).join("\n")))
  })
  return blocks
}

// ── migrations ───────────────────────────────────────────────────────────
const RULES = [
  [/\b(?:create(?:\s+or\s+replace)?|drop)\s+(function|procedure|(?:constraint\s+)?trigger|policy)\s+(?:if\s+exists\s+)?([\w."]+)/gi, (m) => `${m[1].toLowerCase().replace(/\s+/g, " ")} ${m[2]}`],
  [/\b(?:add|drop)\s+constraint\s+(?:if\s+exists\s+)?([\w."]+)/gi, (m) => `constraint ${m[1]}`],
  [/\bcreate\s+unique\s+index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?([\w."]+)/gi, (m) => `unique index ${m[1]}`],
  [/\balter\s+(?:column\s+)?([\w."]+)\s+(?:set|drop)\s+not\s+null/gi, (m) => `NOT NULL of ${m[1]}`],
  [/\bcheck\s*\(/gi, () => "a CHECK"],
]

/** The functions, triggers, policies and constraints a migration changes. Pure. */
export function changesRule(sql) {
  // comments and quoted text don't count, except the SQL an EXECUTE runs
  const code = sql.replace(/--.*|\/\*[\s\S]*?\*\/|(\bexecute\s+(?:format\s*\(\s*)?)?'(?:[^']|'')*'/gi, (all, execute) => (execute ? all : " "))
  return [...new Set(RULES.flatMap(([re, name]) => [...code.matchAll(re)].map(name)))]
}

/** `-- @test: none — <reason>` in the first 40 lines, or null. Pure. */
export function testWaiver(sql) {
  const m = sql.split("\n").slice(0, 40).join("\n").match(/^--\s*@test\b:?[ \t]*none\b[ \t]*[—–:-]*[ \t]*(.*?)[ \t]*$/m)
  return m ? { reason: m[1] } : null
}

// ── the database lab ─────────────────────────────────────────────────────
/** Runs the whole suite in its own process, unless it passed with these same files. */
export function runLab(project, log = console.error) {
  const state = join(project, LAST_RUN)
  try {
    const key = suiteKey(new Lab(project))
    const last = readJson(state)
    if (last?.key === key && last.passed) return { passed: `the ${last.total} database check(s) already passed with these files` }
  } catch (e) {
    return { failures: [`the database tests could not run: ${e.message}`] }
  }
  log("preflight: running the database tests…")
  rmSync(state, { force: true })
  const script = fileURLToPath(new URL("./db-lab.mjs", import.meta.url))
  const r = spawnSync(process.execPath, [script, "test"], { cwd: project, env: { ...process.env, CLAUDE_PROJECT_DIR: project }, encoding: "utf8", timeout: LAB_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 })
  const run = readJson(state)
  if (!run || (r.status !== 0 && !run.failed.length)) {
    const why = r.error?.code === "ETIMEDOUT" ? `stopped after ${LAB_TIMEOUT_MS / 60_000} minutes` : squash((r.stderr || r.stdout || r.error?.message || "").split("\n").slice(-6).join(" "))
    return { failures: [`the database tests could not run: ${why}`] }
  }
  if (run.passed) return { passed: `${run.total} of ${run.total} database check(s) passed` }
  const failures = run.failed.slice(0, MAX_FAILURES).map((f) => `database test failed: \`${f.file}\` — ${f.name}: ${squash(f.message).slice(0, 300)}`)
  if (run.failed.length > MAX_FAILURES) failures.push(`… ${run.failed.length - MAX_FAILURES} more database checks failed — \`db lab test\` lists them`)
  return { failures }
}

// ── the uncommitted work ─────────────────────────────────────────────────
/** `file` and the changes that edited it, when recorded. */
function namer(project) {
  let owners
  return (file) => {
    if (!owners) {
      const events = readRecord(project)
      owners = events.length ? fileOwners(events, commitTimes(project, events)) : new Map()
    }
    const items = [...(owners.get(file)?.owners ?? [])].map(itemName)
    return `\`${file}\`${items.length ? ` (${items.join(", ")})` : ""}`
  }
}

/**
 * What the uncommitted work owes in tests.
 * @returns {{ violations: string[], warnings: string[], notes: string[] }}
 */
export function testGate(root, project, { lab = true, log } = {}) {
  const out = { violations: [], warnings: [], notes: [] }
  const prefix = relative(root, project).replaceAll("\\", "/")
  const inRoot = (file) => (prefix ? `${prefix}/${file}` : file)
  const { status, added } = collectChanges(root, "HEAD")
  // project-relative path → git status
  const files = new Map([...status].filter(([f]) => !prefix || f.startsWith(`${prefix}/`)).map(([f, st]) => [prefix ? f.slice(prefix.length + 1) : f, st]))
  if (!files.size) return out
  const headText = (rootFile) => tryGit(root, ["show", `HEAD:${rootFile}`]) ?? ""
  const named = namer(project)

  // scenarios
  const specs = livingSpecs(project).filter((s) => files.has(s.path))
  const changed = specs.flatMap((s) => changedScenarios(headText(inRoot(s.path)), s.text).map((c) => ({ ...c, cap: s.cap, spec: s.path })))
  if (changed.length) {
    const tests = testFiles(root)
    const fresh = new Map()
    for (const [file, lines] of added) if (itemOfPath(prefix ? file.slice(prefix.length + 1) : file)) for (const [id, why] of scenarioChecks(lines.map((l) => l.text).join("\n"))) fresh.set(id, why)
    const rows = new Map([...listChanges(project).flatMap((c) => [...scenarioChecks(c.tasksText)]), ...fresh])
    const before = new Map([...status].filter(([f, st]) => (isTest(f) || isLabTest(f)) && !["A", "?"].includes(st)).map(([f]) => [f, headText(f)]))
    const textOf = new Map(tests.map((t) => [t.path, t.text]))
    const untested = []
    for (const [i, t] of traceScenarios(changed, tests, rows).entries()) {
      const c = changed[i]
      if (!t.covered) untested.push(c)
      if (c.isNew || !t.tests.length || fresh.has(c.id)) continue
      const old = new Set([...before.values()].flatMap((text) => testBlocks(text, c.id)))
      const same = (file) => !status.has(file) || testBlocks(textOf.get(file), c.id).every((b) => old.has(b))
      if (t.tests.every(same))
        out.violations.push(`scenario ${c.id} changed in ${named(c.spec)}, but its test didn't: ${t.tests.map((f) => `\`${f}\``).join(", ")} — update the test, or add the row \`| ${c.id} | <why it still proves it> | ✅ |\` to the work file`)
    }
    if (untested.length) {
      const byCap = new Map()
      for (const c of untested) byCap.set(c.cap, [...(byCap.get(c.cap) ?? []), c])
      const list = [...byCap].sort(([a], [b]) => a.localeCompare(b)).map(([cap, l]) => {
        const ids = l.map((c) => c.id.slice(cap.length + 1))
        return `${cap}: ${ids.slice(0, MAX_IDS).join(", ")}${ids.length > MAX_IDS ? ` and ${ids.length - MAX_IDS} more` : ""}`
      })
      out.warnings.push(`${untested.length} new or changed scenario(s) without a test or a ✅ row — ${list.join("; ")}`)
    }
  }

  // database
  const labTests = testFilesFor(project, [])
  if (!labTests.length) return out
  const dir = `${dbConfig(readProject(project)).migrationsDir.replace(/^\.\/|\/+$/g, "")}/`
  const migrations = [...files].filter(([f]) => f.startsWith(dir) && f.endsWith(".sql"))
  const labFiles = [...files].filter(([f]) => f.startsWith(`${TESTS_DIR}/`))
  const testChanged = labFiles.some(([f, st]) => isLabTest(f) && st !== "D")
  for (const [file, st] of migrations) {
    if (!["A", "?"].includes(st) || !existsSync(join(project, file))) continue
    const sql = readFileSync(join(project, file), "utf8")
    const rules = changesRule(sql)
    if (!rules.length) continue
    const waiver = testWaiver(sql)
    if (waiver?.reason) out.notes.push(`${named(file)} needs no database test: ${waiver.reason}`)
    else if (waiver) out.violations.push(`${named(file)} says \`@test: none\` without a reason — \`-- @test: none — <reason>\``)
    else if (!testChanged)
      out.violations.push(`${named(file)} changes ${rules.slice(0, 3).join(", ")}${rules.length > 3 ? ` and ${rules.length - 3} more` : ""}, but no test in ${TESTS_DIR}/ changed — add or update one, or write \`-- @test: none — <reason>\` at the top of the migration`)
  }
  if (!migrations.length && !labFiles.length) return out
  if (!lab) out.warnings.push("the database tests were not run (--no-lab)")
  else {
    const r = runLab(project, log)
    if (r.passed) out.notes.push(r.passed)
    out.violations.push(...(r.failures ?? []))
  }
  return out
}
