#!/usr/bin/env node
// Project rules checked by preflight on added lines: work/rules/<name>.json with
// { files, pattern, flags?, message, level: "warn" | "block", bad, good }. A rule only
// runs when its own examples prove it: `bad` must match and `good` must not.
//
//   node rules.mjs                 list the rules and whether their examples hold (exit 1 = one is off)
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { runInNewContext } from "node:vm"
import { findProjectDir } from "./config.mjs"

export const RULES_DIR = "work/rules"
/** One rule over every added line; a pattern slower than this is a broken pattern. */
const TIMEOUT_MS = 1000

/** `**` any folders, `*` and `?` inside one, `{a,b}` alternatives; everything else is literal. Pure. */
export function globToRegExp(glob) {
  let depth = 0
  const source = glob.replace(/\*\*\/|\*\*|\*|\?|[{},]|[\\^$.|+()[\]]/g, (t) => {
    if (t === "**/") return "(?:.*/)?"
    if (t === "**") return ".*"
    if (t === "*") return "[^/]*"
    if (t === "?") return "[^/]"
    if (t === "{") return depth++, "(?:"
    if (t === "}") return depth > 0 ? (depth--, ")") : "\\}"
    if (t === ",") return depth > 0 ? "|" : ","
    return `\\${t}`
  })
  return new RegExp(`^${source}$`)
}

/** Indexes of the lines a pattern matches; throws on an invalid or too slow pattern. */
export function matchingLines(pattern, flags, lines, timeout = TIMEOUT_MS) {
  // A separate context is the only way to stop a regular expression that backtracks forever.
  try {
    return JSON.parse(runInNewContext("const re = new RegExp(pattern, flags); JSON.stringify(lines.flatMap((l, i) => (re.lastIndex = 0, re.test(l)) ? [i] : []))", { pattern, flags, lines }, { timeout }))
  } catch (e) {
    throw new Error(e.code === "ERR_SCRIPT_EXECUTION_TIMEOUT" ? "the pattern is too slow" : `invalid pattern: ${e.message}`)
  }
}

const list = (v) => (Array.isArray(v) ? v : [v])
const texts = (v) => list(v).filter((x) => typeof x === "string" && x)

/** Why a rule can't be used, or null. Pure (runs its pattern). */
export function ruleProblem(rule) {
  if (!rule || typeof rule !== "object") return "not a JSON object"
  for (const field of ["files", "pattern", "message", "bad", "good"]) if (!texts(rule[field]).length) return `missing \`${field}\``
  if (!["warn", "block", undefined].includes(rule.level)) return "`level` is warn or block"
  try {
    const bad = texts(rule.bad)
    if (matchingLines(rule.pattern, rule.flags, bad).length < bad.length) return "a `bad` example doesn't match"
    if (matchingLines(rule.pattern, rule.flags, texts(rule.good)).length) return "a `good` example matches"
  } catch (e) {
    return e.message
  }
  return null
}

/** @returns {{ name, rule, problem: string|null }[]} */
export function loadRules(project) {
  const dir = join(project, RULES_DIR)
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => {
    const name = f.slice(0, -5)
    try {
      const rule = JSON.parse(readFileSync(join(dir, f), "utf8"))
      return { name, rule, problem: ruleProblem(rule) }
    } catch (e) {
      return { name, rule: null, problem: `not valid JSON: ${e.message}` }
    }
  })
}

/**
 * Checks added lines against the rules.
 * @param added Map<file, { line, text }[]>
 * @returns {{ warnings: string[], violations: string[] }}
 */
export function checkRules(rules, added) {
  const result = { warnings: [], violations: [] }
  for (const { name, rule, problem } of rules) {
    const off = (why) => result.warnings.push(`rule \`${name}\` is off: ${why} (\`${RULES_DIR}/${name}.json\`)`)
    if (problem) {
      off(problem)
      continue
    }
    const globs = texts(rule.files).map(globToRegExp)
    const lines = [...added].filter(([f]) => globs.some((g) => g.test(f))).flatMap(([file, ls]) => ls.map((l) => ({ file, ...l })))
    try {
      for (const i of matchingLines(rule.pattern, rule.flags, lines.map((l) => l.text)))
        result[rule.level === "block" ? "violations" : "warnings"].push(`\`${lines[i].file}:${lines[i].line}\` ${rule.message} (rule \`${name}\`)`)
    } catch (e) {
      off(e.message)
    }
  }
  return result
}

function main() {
  const rules = loadRules(findProjectDir() ?? process.cwd())
  if (!rules.length) console.log(`No rules in ${RULES_DIR}/.`)
  for (const { name, rule, problem } of rules) console.log(problem ? `✗ ${name} is off: ${problem}` : `✓ ${name} (${rule.level ?? "warn"}) ${texts(rule.files).join(", ")} — ${rule.message}`)
  return rules.some((r) => r.problem) ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exit(main())
