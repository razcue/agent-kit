#!/usr/bin/env node
// Work tracking: fast-track features (work/features/) and changes
// (work/changes/NNN-slug/: proposal, delta specs, plan, tasks), their status and
// next task, and traceability (scenario → test or verified check). Living specs
// (work/specs/<capability>/spec.md) are handled by specs.mjs.
//
//   node work.mjs status              active work with progress and next task
//   node work.mjs board               regenerate work/BOARD.md
//   node work.mjs trace [NNN]         scenarios (or legacy AC-n) → tests or ✅ checks
//   node work.mjs new feature|change <slug> [--title "…"]   next number + files from the templates
//   node work.mjs park <id> [--note "where it stopped"]      set an active item aside (branch + next task kept)
//   node work.mjs resume <id | words>                         bring a parked item back to its previous status
//   node work.mjs files <id> [--all]                         its uncommitted files: only its own (+ git add command), its lines of shared ones (+ patch), unassigned
//   node work.mjs check <id> [--keep]                        run the project's checks on the last commit + its files, in a temporary folder
//   node work.mjs use <id>                                   this session works on that item (normally found by itself)
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { pathToFileURL } from "node:url"
import { repoRoot, tryGit } from "./changes.mjs"
import { PLUGIN_ROOT, findProjectDir } from "./config.mjs"
import { filesOf, renderFiles, useItem, writePatch } from "./files.mjs"
import { parseFrontmatter } from "./knowledge.mjs"
import { checkItem } from "./partial.mjs"
import { changeScenarios, lintProject, listChanges, livingSpecs, parseSpec, scenarioChecks, testFiles, traceScenarios } from "./specs.mjs"

export { testFiles }
export const ACTIVE = new Set(["in-progress", "draft", "approved"])

/** Checklist progress of a Markdown text: counts and the first open item. */
export function progress(text) {
  const items = [...text.matchAll(/^\s*- \[( |x|X)\] (.+)$/gm)]
  const open = items.find((m) => m[1] === " ")
  return { done: items.filter((m) => m[1] !== " ").length, total: items.length, next: open?.[2].trim() ?? null }
}

const title = (text, fallback) => text.match(/^# (.+)$/m)?.[1].trim() ?? fallback

export function collectWork(project) {
  const items = []
  const features = join(project, "work", "features")
  if (existsSync(features))
    for (const file of readdirSync(features).filter((f) => f.endsWith(".md")).sort()) {
      const text = readFileSync(join(features, file), "utf8")
      const { data } = parseFrontmatter(text)
      items.push({ kind: "feature", id: basename(file, ".md"), path: `work/features/${file}`, title: title(text, file), status: data.status || "in-progress", branch: data.branch, note: data.note, ...progress(text) })
    }
  for (const c of listChanges(project))
    items.push({
      kind: "change",
      id: c.id,
      path: c.path,
      title: title(c.text, c.id),
      status: c.status,
      merged: c.merged,
      branch: parseFrontmatter(c.text).data.branch,
      note: parseFrontmatter(c.text).data.note,
      ...progress(c.tasksText),
      specText: c.text,
      tasksText: c.tasksText,
      deltas: c.deltas,
    })
  return items.sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "feature" ? -1 : 1))
}

// ── parking ──────────────────────────────────────────────────────────────
/**
 * Frontmatter fields set (string) or removed (null), other lines untouched; a replaced
 * value keeps its trailing ` # comment`. Pure.
 */
export function setFrontmatter(text, fields) {
  const has = text.startsWith("---\n") && text.indexOf("\n---", 4) !== -1
  const end = has ? text.indexOf("\n---", 4) : -1
  const lines = has ? text.slice(4, end).split("\n") : []
  const done = new Set()
  const out = []
  for (const line of lines) {
    const m = line.match(/^([\w-]+):\s*(.*)$/)
    if (!m || !(m[1] in fields)) {
      out.push(line)
      continue
    }
    done.add(m[1])
    if (fields[m[1]] === null) continue
    const comment = m[2].match(/\s+#.*$/)?.[0] ?? ""
    out.push(`${m[1]}: ${fields[m[1]]}${comment}`)
  }
  for (const [k, v] of Object.entries(fields)) if (!done.has(k) && v !== null) out.push(`${k}: ${v}`)
  return `---\n${out.join("\n")}${has ? text.slice(end) : `\n---\n${text}`}`
}

const workFile = (project, w) => join(project, w.kind === "feature" ? w.path : join(w.path, listChanges(project).find((c) => c.id === w.id)?.file ?? "proposal.md"))
const byRef = (w, ref) => w.id === ref || w.id.startsWith(`${ref}-`)
/** The `changes/073-slug` or `features/012-slug` key of the one item a reference names. */
export function itemKey(project, ref) {
  const [, kind, id] = String(ref ?? "").match(/^(?:(change|feature)s?[/ ])?(.+)$/) ?? []
  const items = id ? collectWork(project).filter((w) => byRef(w, id) && (!kind || w.kind === kind)) : []
  const open = items.length > 1 ? items.filter((w) => ACTIVE.has(w.status)) : items
  const hits = open.length ? open : items
  if (!hits.length) throw new Error(`no feature or change "${ref ?? ""}"`)
  if (hits.length > 1) throw new Error(`"${ref}" matches ${hits.map((w) => `${w.kind}s/${w.id}`).join(", ")}; name one`)
  return `${hits[0].kind}s/${hits[0].id}`
}
const currentBranch = (project) => tryGit(project, ["rev-parse", "--abbrev-ref", "HEAD"]) ?? "HEAD"
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim()

/** Park an active feature or change: status parked + branch, date, previous status, note. */
export function parkWork(project, ref, { note = "", branch, date = new Date().toISOString().slice(0, 10) } = {}) {
  const items = collectWork(project).filter((w) => byRef(w, String(ref)))
  const active = items.filter((w) => ACTIVE.has(w.status))
  if (!active.length) {
    if (items.length) throw new Error(`${items[0].id} is ${items[0].status}`)
    throw new Error(`no active item ${ref}`)
  }
  if (active.length > 1) throw new Error(`"${ref}" matches ${active.map((w) => w.id).join(", ")}`)
  const w = active[0]
  const file = workFile(project, w)
  const fields = { status: "parked", branch: branch ?? currentBranch(project), parked: date, parkedFrom: w.status }
  if (oneLine(note)) fields.note = oneLine(note)
  writeFileSync(file, setFrontmatter(readFileSync(file, "utf8"), fields))
  return { item: w, message: `parked ${w.kind} ${w.id} (${fields.branch})${w.next ? `; next: ${w.next}` : ""}` }
}

/** Resume one parked item by id or words (all must appear in its id or title). */
export function resumeWork(project, query) {
  const parked = collectWork(project).filter((w) => w.status === "parked")
  const q = String(query ?? "").trim()
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  let hits = parked.filter((w) => byRef(w, q))
  if (!hits.length) hits = parked.filter((w) => words.length && words.every((x) => `${w.id} ${w.title}`.toLowerCase().includes(x)))
  if (!hits.length) throw new Error(`no parked item matches "${q}"${parked.length ? ` (parked: ${parked.map((w) => w.id).join(", ")})` : ""}`)
  if (hits.length > 1) throw new Error(`"${q}" matches several parked items: ${hits.map((w) => w.id).join(", ")}; name one`)
  const w = hits[0]
  const file = workFile(project, w)
  const { data } = parseFrontmatter(readFileSync(file, "utf8"))
  const back = data.parkedFrom || (w.kind === "feature" ? "in-progress" : "approved")
  writeFileSync(file, setFrontmatter(readFileSync(file, "utf8"), { status: back, parked: null, parkedFrom: null }))
  const here = currentBranch(project)
  return {
    item: w,
    message: `resumed ${w.kind} ${w.id} (${back}): branch ${data.branch ?? "?"}; next: ${w.next ?? "—"}${data.note ? `; note: ${data.note}` : ""}`,
    warning: data.branch && data.branch !== here ? `parked on ${data.branch}; switch branch first (the user runs git)` : null,
  }
}

// ── legacy acceptance criteria (`**AC-n**` + `NNN/AC-n` in tests) ──────────
export function parseACs(specText) {
  return [...new Set([...specText.matchAll(/\*\*AC-(\d+)\*\*/g)].map((m) => Number(m[1])))].sort((a, b) => a - b)
}

/** Verified rows of the tasks.md verification table: `| AC-n | evidence | ✅ |` */
export function verifiedChecks(tasksText) {
  const ok = new Map()
  for (const m of tasksText.matchAll(/^\|\s*AC-(\d+)\s*\|\s*([^|]*?)\s*\|\s*✅\s*\|/gm)) if (m[2]) ok.set(Number(m[1]), m[2])
  return ok
}

/** @param tests [{ path, text }] */
export function trace(spec, tests) {
  const num = spec.id.match(/^\d+/)?.[0] ?? spec.id
  const checks = verifiedChecks(spec.tasksText)
  return parseACs(spec.specText).map((n) => {
    const ref = new RegExp(`\\b0*${Number(num)}\\/AC-${n}\\b`)
    const byTest = tests.filter((t) => ref.test(t.text)).map((t) => t.path)
    return { ac: `AC-${n}`, tests: byTest, check: checks.get(n) ?? null, covered: byTest.length > 0 || checks.has(n) }
  })
}

/** A change's trace rows `{ id, tests, check, covered }`: by scenario id when it has deltas, else legacy AC-n. */
export function traceChange(change, tests) {
  if (change.deltas?.length) return traceScenarios(changeScenarios(change), tests, scenarioChecks(change.tasksText))
  return trace(change, tests).map((r) => ({ ...r, id: r.ac }))
}

/**
 * Everything preflight reports about work and specs:
 * gaps — approved/done changes with uncovered scenarios (or legacy ACs);
 * unmerged — done changes whose deltas aren't in the living specs;
 * living — uncovered / total living-spec scenarios; lint — notation errors.
 */
export function workGaps(project, tests) {
  const changes = collectWork(project).filter((w) => w.kind === "change")
  const gaps = changes
    .filter((c) => c.status === "approved" || c.status === "done")
    .map((c) => ({ spec: { id: c.id, status: c.status, legacy: !c.deltas.length }, missing: traceChange(c, tests).filter((r) => !r.covered).map((r) => r.id) }))
    .filter((g) => g.missing.length)
  const unmerged = changes.filter((c) => c.status === "done" && c.deltas.length && !c.merged).map((c) => c.id)
  const checks = new Map(changes.flatMap((c) => [...scenarioChecks(c.tasksText)]))
  const scenarios = livingSpecs(project).flatMap((s) => parseSpec(s.text).requirements.flatMap((r) => r.scenarios.filter((x) => x.req)))
  const rows = traceScenarios(scenarios, tests, checks)
  const lint = lintProject(project).flatMap((r) => r.errors.map((e) => `${r.file}: ${e}`))
  return { gaps, unmerged, living: { uncovered: rows.filter((r) => !r.covered).length, total: rows.length }, lint }
}

/** Approved/done changes with uncovered items (kept for 0.12 callers). */
export function traceGaps(project, root) {
  return workGaps(project, testFiles(root)).gaps
}

/** Next free NNN among names like "004-x" / "004-x.md". */
export function nextNumber(names) {
  const max = names.reduce((n, name) => Math.max(n, Number(name.match(/^(\d+)-/)?.[1] ?? 0)), 0)
  return String(max + 1).padStart(3, "0")
}

const FEATURE_TEMPLATE = (title) => `---
status: in-progress # in-progress | parked | done
---

# ${title}

- [ ] <task>
  - evidence: <command → result, or what you checked>
`

const ls = (dir) => (existsSync(dir) ? readdirSync(dir) : [])

/** Creates a feature file or a change folder; returns the created paths (relative). */
export function createWork(project, kind, slug, title) {
  if (kind === "spec") kind = "change"
  if (!["feature", "change"].includes(kind)) throw new Error("kind must be feature or change")
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug ?? "")) throw new Error("slug: lower-case words joined by -, e.g. invoice-export")
  const heading = title || slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())
  if (kind === "feature") {
    const base = join(project, "work", "features")
    mkdirSync(base, { recursive: true })
    const id = `${nextNumber(readdirSync(base))}-${slug}`
    writeFileSync(join(base, `${id}.md`), FEATURE_TEMPLATE(heading))
    return [`work/features/${id}.md`]
  }
  const base = join(project, "work", "changes")
  const id = `${nextNumber([...ls(base), ...ls(join(project, "work", "specs"))])}-${slug}`
  mkdirSync(join(base, id), { recursive: true })
  const created = []
  for (const file of ["proposal.md", "plan.md", "tasks.md"]) {
    const text = readFileSync(join(PLUGIN_ROOT, "skills", "spec", "templates", file), "utf8").replaceAll("NNN-slug", id).replaceAll("<Title>", heading)
    writeFileSync(join(base, id, file), text)
    created.push(`work/changes/${id}/${file}`)
  }
  return created
}

/** Old layout (≤ 0.12): work/specs/NNN-slug/ → work/changes/NNN-slug/, moved untouched. */
export function migrateWorkLayout(project) {
  const from = join(project, "work", "specs")
  const moved = []
  for (const id of ls(from).filter((d) => /^\d+-/.test(d) && existsSync(join(from, d, "spec.md")))) {
    const to = join(project, "work", "changes", id)
    if (existsSync(to)) continue
    mkdirSync(join(project, "work", "changes"), { recursive: true })
    renameSync(join(from, id), to)
    moved.push(`work/specs/${id} → work/changes/${id}`)
  }
  return moved
}

export function renderBoard(items) {
  const rows = [
    "# Work board",
    "",
    "<!-- generated by `work.mjs board` — edit the work files, not this table -->",
    "",
    "| Work | Status | Progress | Next |",
    "|---|---|---|---|",
  ]
  for (const w of items) {
    const status = w.kind === "change" && w.status === "done" && w.deltas?.length && !w.merged ? "done (not merged)" : w.status
    rows.push(`| [${w.kind} ${w.id}](${w.path.replace(/^work\//, "")}) — ${w.title} | ${status} | ${w.total ? `${w.done}/${w.total}` : "—"} | ${w.next ?? "—"} |`)
  }
  if (!items.length) rows.push("| _none yet_ | | | |")
  return `${rows.join("\n")}\n`
}

export function main(argv) {
  const [cmd, id] = argv
  const project = findProjectDir() ?? process.cwd()
  if (cmd === "new") {
    const t = argv.indexOf("--title")
    const created = createWork(project, argv[1], argv[2], t !== -1 ? argv[t + 1] : "")
    for (const f of created) console.log(`created ${f}`)
    writeFileSync(join(project, "work", "BOARD.md"), renderBoard(collectWork(project)))
    return 0
  }
  if (cmd === "status") {
    const active = collectWork(project).filter((w) => ACTIVE.has(w.status))
    if (!active.length) console.log("No active work.")
    for (const w of active)
      console.log(`${w.kind} ${w.id} — ${w.status}${w.total ? `, ${w.done}/${w.total}` : ""}${w.next ? ` — next: ${w.next}` : ""}`)
    return 0
  }
  if (cmd === "board") {
    writeFileSync(join(project, "work", "BOARD.md"), renderBoard(collectWork(project)))
    console.log("wrote work/BOARD.md")
    return 0
  }
  if (cmd === "trace") {
    const root = repoRoot(project) ?? project
    const tests = testFiles(root)
    const changes = collectWork(project).filter((w) => w.kind === "change" && (!id || w.id.startsWith(id)))
    if (!changes.length) console.log(id ? `No change matching "${id}".` : "No changes.")
    let missing = 0
    for (const c of changes) {
      const rows = traceChange(c, tests)
      console.log(`## ${c.id} (${c.status}${c.merged ? `, merged ${c.merged}` : ""})`)
      if (!rows.length) console.log(c.deltas.length ? "- no scenarios in the delta specs" : "- no delta specs (specs/<capability>.md) and no **AC-n**")
      for (const r of rows) {
        const how = r.tests.length ? r.tests.join(", ") : r.check ? `check: ${r.check}` : "✗ not covered"
        console.log(`- ${r.id} — ${how}`)
        if (!r.covered) missing++
      }
    }
    return missing ? 1 : 0
  }
  if (cmd === "files" || cmd === "use" || cmd === "check") {
    try {
      const item = itemKey(project, argv.slice(1).find((a) => !a.startsWith("--")))
      if (cmd === "check") return checkItem(project, item, { keep: argv.includes("--keep") })
      if (cmd === "use") {
        useItem(project, item)
        console.log(`this session works on ${item}`)
      } else {
        const files = filesOf(project, item)
        console.log(renderFiles(item, files, { all: argv.includes("--all"), patch: writePatch(project, item, files.shared) }))
      }
      return 0
    } catch (e) {
      console.error(`work: ${e.message}`)
      return 1
    }
  }
  if (cmd === "park" || cmd === "resume") {
    try {
      const n = argv.indexOf("--note")
      const r = cmd === "park" ? parkWork(project, id, { note: n !== -1 ? argv[n + 1] : "" }) : resumeWork(project, argv.slice(1).filter((a) => !a.startsWith("--")).join(" "))
      writeFileSync(join(project, "work", "BOARD.md"), renderBoard(collectWork(project)))
      console.log(r.message)
      if (r.warning) console.log(`warning: ${r.warning}`)
      return 0
    } catch (e) {
      console.error(e.message)
      return 1
    }
  }
  console.log('usage: work.mjs status | board | trace [NNN] | new feature|change <slug> [--title "…"] | park <id> [--note "…"] | resume <id | words> | files <id> [--all] | check <id> [--keep] | use <id>')
  return 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exit(main(process.argv.slice(2)))
