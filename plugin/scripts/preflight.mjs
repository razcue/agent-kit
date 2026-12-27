#!/usr/bin/env node
// Pre-merge checklist from the diff between the merge base and the working
// tree (committed + staged + unstaged + untracked). Read-only git.
// The tests are checked on the uncommitted work only (test-gate.mjs).
//
//   node preflight.mjs [base-branch] [--no-lab]   exit 1 when a violation is found; --no-lab: don't run the database tests
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"
import { baseBranch, collectChanges, fetchAgeDays, repoFiles, repoRoot } from "./changes.mjs"
import { SCRIPT_EXT, parseHeader } from "./scripts.mjs"
import { findProjectDir, readJson } from "./config.mjs"
import { projectTestConfig, tddStatus } from "./tdd.mjs"
import { testFiles, workGaps } from "./work.mjs"
import { emptyTypecheck } from "./partial.mjs"
import { checkRules, loadRules } from "./rules.mjs"
import { qaPreflight } from "./qa.mjs"
import { testGate } from "./test-gate.mjs"

export { addedLines } from "./changes.mjs"

const MIGRATION = /(^|\/)migrations\/[^/]+\.sql$/
const CODE = /\.(ts|js|mjs|cjs|vue)$/
const SECRET_PATTERNS = [
  [/eyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{10,}/, "JWT-like token"],
  [/\bsk-[A-Za-z0-9_-]{20,}/, "API secret key"],
  [/\b(SERVICE_ROLE(_KEY)?|SECRET|PASSWORD|API_KEY|PRIVATE_KEY)\w*\s*[=:]\s*["']?(?!your|example|xxx|changeme)[^\s"'$]{16,}/i, "credential assignment"],
]

const FETCH_MAX_DAYS = 7

/** Groups of migrations in one folder with the same leading number, when one of them is new. */
export function duplicateMigrations(files, status) {
  const groups = new Map()
  for (const f of files.filter((f) => MIGRATION.test(f))) {
    const key = f.match(/^(.*\/)?(\d+)[^/]*$/)?.slice(1).join("")
    if (key) groups.set(key, [...(groups.get(key) ?? []), f])
  }
  return [...groups.values()].filter((g) => g.length > 1 && g.some((f) => ["A", "?"].includes(status.get(f))))
}

/**
 * @param untested changed logic files without a test (only passed in sdd-tdd projects)
 * @param undocumentedScripts changed scripts under scripts/ without @summary/@usage
 * @param gaps approved/done changes with scenarios (or legacy ACs) not covered by a test or a ✅ check
 * @param unmerged done changes whose delta specs are not merged into the living specs
 * @param living uncovered / total living-spec scenarios
 * @param lint spec notation errors (`file: message`)
 * @param sameNumber groups of migrations sharing a number (duplicateMigrations)
 * @param fetchAge days since the last `git fetch`, or null
 * @param rules warnings and violations of the project's own rules (rules.mjs)
 * @param typechecks why a package's typecheck script looks at no files
 * @param qa QA warnings from qaPreflight (stale checklist, unknown fixtures, migrations without seed/purge changes)
 * @param gate tests owed by the uncommitted work (test-gate.mjs)
 */
export function analyze({ status, added, untested = [], undocumentedScripts = [], gaps = [], unmerged = [], living = null, lint = [], qa = null, sameNumber = [], fetchAge = null, rules = null, typechecks = [], gate = null }) {
  const report = { violations: [], database: [], configuration: [], dependencies: [], warnings: [] }
  if (fetchAge > FETCH_MAX_DAYS)
    report.warnings.push(`the last \`git fetch\` was ${fetchAge} days ago — run it so this compares with the current main branch`)
  for (const group of sameNumber)
    report.warnings.push(`migrations with the same number: ${group.map((f) => `\`${f}\``).join(", ")} — rename the new one`)
  report.warnings.push(...typechecks)
  report.violations.push(...(gate?.violations ?? []), ...(rules?.violations ?? []))
  report.warnings.push(...(gate?.warnings ?? []))
  report.database.push(...(gate?.notes ?? []))
  report.warnings.push(...(rules?.warnings ?? []))
  for (const file of untested) report.violations.push(`\`${file}\` changed without a test — TDD: write the failing test first`)
  for (const file of undocumentedScripts)
    report.violations.push(`\`${file}\` has no @summary/@usage header — document it (scripts skill)`)
  for (const { spec, missing } of gaps) {
    const how = spec.legacy
      ? `reference \`${spec.id.match(/^\d+/)?.[0] ?? spec.id}/AC-n\` in a test`
      : "start a test name with the scenario id"
    const msg = `change \`${spec.id}\` (${spec.status}): ${missing.join(", ")} not covered — ${how} or add a ✅ row to tasks.md`
    if (spec.status === "done") report.violations.push(msg)
    else report.warnings.push(msg)
  }
  for (const id of unmerged)
    report.violations.push(`change \`${id}\` is done but not merged into the living specs — run \`specs.mjs merge ${id.match(/^\d+/)?.[0] ?? id}\``)
  if (living?.uncovered)
    report.warnings.push(`${living.uncovered} of ${living.total} living-spec scenario(s) not covered by a test or ✅ check — \`specs.mjs trace\``)
  for (const msg of lint) report.warnings.push(`spec notation: ${msg}`)
  if (qa?.migrationsWithoutSeed.length)
    report.warnings.push(`migrations changed (${qa.migrationsWithoutSeed.map((f) => `\`${f}\``).join(", ")}) but test data seed.sql / purge.sql didn't — add fixtures for the new scenarios and keep the purge order complete`)
  if (qa?.outOfSync) report.warnings.push("QA checklist is out of date with the living specs — run `qa.mjs sync`")
  for (const u of qa?.unknown ?? []) report.warnings.push(`seed.sql:${u.line} @fixture names unknown scenario ${u.id}`)
  for (const [file, st] of status) {
    if (!MIGRATION.test(file)) continue
    if (st === "A" || st === "?") report.database.push(`apply new migration \`${file}\``)
    else report.violations.push(`\`${file}\` (${st}): an existing migration was changed — add a new migration instead`)
  }
  for (const [file, lines] of added) {
    for (const { line, text } of lines) {
      const at = `\`${file}:${line}\``
      if (file.endsWith(".sql") && /\bGRANT\b.*\bTO\s+(anon|authenticated)\b/i.test(text))
        report.violations.push(`${at} grants to anon/authenticated — the browser must never reach the Data API`)
      for (const [re, label] of SECRET_PATTERNS)
        if (re.test(text)) report.violations.push(`${at} possible secret (${label})`)
      for (const [, name] of text.matchAll(/process\.env\.([A-Z0-9_]+)/g))
        report.configuration.push(`env var \`${name}\` used at ${at}`)
      if (/(^|\/)\.env\.example$/.test(file) && /^[A-Z0-9_]+=/.test(text))
        report.configuration.push(`new env var \`${text.split("=")[0]}\` (${at}) — set it in every environment`)
      if (/(^|\/)package\.json$/.test(file) && /^\s*"[^"]+":\s*"(\^|~|\d|workspace:|npm:)/.test(text) && !/"(version|name)"/.test(text))
        report.dependencies.push(`${text.trim().replace(/,$/, "")} in \`${file}\``)
      if (CODE.test(file) && /\bconsole\.(log|debug)\(|\bdebugger\b/.test(text))
        report.warnings.push(`${at} debug leftover: \`${text.trim().slice(0, 80)}\``)
    }
  }
  return report
}

export function render(report, base) {
  const out = [`# Preflight vs \`${base}\``, ""]
  const section = (title, items) => {
    out.push(`## ${title}`, "", ...(items.length ? [...new Set(items)].map((i) => `- ${i}`) : ["- none"]), "")
  }
  section("Violations (must fix)", report.violations)
  section("Database", report.database)
  section("Configuration", report.configuration)
  section("Dependencies", report.dependencies)
  section("Warnings", report.warnings)
  out.push(report.violations.length ? "**BLOCK**" : "**PASS**")
  return out.join("\n")
}

function main(argv) {
  const [baseArg] = argv.filter((a) => !a.startsWith("--"))
  const root = repoRoot()
  if (!root) {
    console.error("preflight: not a git repository")
    return 2
  }
  const { status, added, label } = collectChanges(root, baseArg)
  const cfg = projectTestConfig(root)
  const files = repoFiles(root)
  const untested =
    cfg.methodology === "sdd-tdd"
      ? tddStatus({ status, files, ignore: cfg.ignore }).untested.map((r) => r.file)
      : []
  const undocumentedScripts = [...status]
    .filter(([f, st]) => st !== "D" && /^scripts\//.test(f) && SCRIPT_EXT.test(f) && !/\.(test|spec)\./.test(f))
    .filter(([f]) => existsSync(join(root, f)))
    .filter(([f]) => {
      const h = parseHeader(readFileSync(join(root, f), "utf8"))
      return !(h.summary && h.usage)
    })
    .map(([f]) => f)

  const project = findProjectDir(root) ?? root
  const work = workGaps(project, testFiles(root))
  const report = analyze({
    status, added, untested, undocumentedScripts,
    gate: testGate(root, project, { lab: !argv.includes("--no-lab") }),
    ...work,
    qa: qaPreflight(project, status),
    sameNumber: duplicateMigrations(files.filter((f) => status.get(f) !== "D"), status),
    typechecks: files.filter((f) => /(^|\/)package\.json$/.test(f)).flatMap((f) => {
      const reason = emptyTypecheck(join(root, dirname(f)), readJson(join(root, f))?.scripts?.typecheck)
      return reason ? [`typecheck in \`${f}\` checks nothing: ${reason}`] : []
    }),
    rules: checkRules(loadRules(project), added),
    fetchAge: fetchAgeDays(root, baseBranch(root, baseArg)),
  })
  console.log(render(report, label))
  return report.violations.length ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exit(main(process.argv.slice(2)))
}
