#!/usr/bin/env node
// Which uncommitted files belong to which work item, so several changes can share
// one working tree. The PostToolUse hook records each edit in .agent-kit/files.jsonl;
// this only reads git and that record. Used through `work.mjs files` and `work.mjs use`.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { git, repoRoot, tryGit } from "./changes.mjs"
import { STATE_DIR } from "./config.mjs"
import { blocksOf, buildPatch, headText, keepCopy, pruneCopies, readCopy, readText, splitFor, undo } from "./split.mjs"

export const RECORD = "files.jsonl"
const MAX_BYTES = 4 * 1024 * 1024
/** A command may be listed as changing what another tool wrote just before it started. */
const SLACK_MS = 1000
/** Files agent-kit rewrites for every change: shared by nature, never announced. */
export const GENERATED = /^(work\/BOARD\.md|work\/qa\/checklist\.(md|html)|scripts\/README\.md|\.knowledge\/(.+\/)?(index|log)\.md)$/

/** `changes/073-slug` or `features/012-slug` for a file inside a work item. Pure. */
export const itemOfPath = (file) => file.match(/^work\/((?:changes|features)\/\d+-[^/]+?)(?:\.md$|\/)/)?.[1] ?? null
/** Number and slug: how a person names an item. */
export const itemName = (item) => item.split("/")[1]

// ── record ───────────────────────────────────────────────────────────────
const recordFile = (project) => join(project, STATE_DIR, RECORD)

export function readRecord(project) {
  const file = recordFile(project)
  if (!existsSync(file)) return []
  return readFileSync(file, "utf8").split("\n").flatMap((l) => {
    try {
      const e = JSON.parse(l)
      return typeof e?.at === "number" ? [e] : []
    } catch {
      return []
    }
  })
}

function append(project, events) {
  if (!events.length) return
  const file = recordFile(project)
  mkdirSync(join(project, STATE_DIR), { recursive: true })
  if (existsSync(file) && statSync(file).size > MAX_BYTES) {
    // Keep what says who a session is; of the edits, the newer half.
    const all = readRecord(project)
    const kept = all.filter((e, i) => !e.file || i > all.length / 2)
    writeFileSync(`${file}.tmp`, kept.map((e) => `${JSON.stringify(e)}\n`).join(""))
    renameSync(`${file}.tmp`, file)
  }
  appendFileSync(file, events.map((e) => `${JSON.stringify(e)}\n`).join(""))
}

/** Uncommitted files under the project: Map<project-relative path, two-letter git status>. */
export function dirtyFiles(project) {
  const prefix = tryGit(project, ["rev-parse", "--show-prefix"]) ?? ""
  const files = new Map()
  // --no-optional-locks: a plain `git status` may rewrite the index.
  const out = git(project, ["--no-optional-locks", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--", "."])
  for (const row of out.split("\0").filter(Boolean)) files.set(row.slice(3 + prefix.length), row.slice(0, 2))
  return files
}

/** First use in a project: remember what was already uncommitted, whose owner nobody recorded. */
export function startRecord(project, now = Date.now()) {
  if (existsSync(recordFile(project)) || !repoRoot(project)) return
  append(project, [{ at: now, before: [...dirtyFiles(project).keys()] }])
}

/** Time (ms) of the last commit of each file on this branch, since the record began. */
export function commitTimes(project, events) {
  const times = new Map()
  if (!events.length) return times
  const since = Math.floor(events.reduce((n, e) => Math.min(n, e.at), Infinity) / 1000) - 1
  const log = tryGit(project, ["-c", "core.quotepath=off", "log", `--since=${since}`, "--format=%x00%ct", "--name-only", "--relative", "-m", "--first-parent"]) ?? ""
  for (const block of log.split("\0").filter(Boolean)) {
    const [ct, ...names] = block.split("\n").filter(Boolean)
    // %ct has whole seconds; an edit within that second counts as committed.
    for (const name of names) if (!times.has(name)) times.set(name, Number(ct) * 1000 + 999)
  }
  return times
}

// ── owners ───────────────────────────────────────────────────────────────
/** The item a session was on at a time: its last one by then, else its first. Pure. */
function sessionItems(events) {
  const by = new Map()
  for (const e of events) if (e.item && !e.file) by.set(e.session, [...(by.get(e.session) ?? []), e])
  for (const list of by.values()) list.sort((a, b) => a.at - b.at)
  return (session, at) => {
    const list = by.get(session)
    return list ? (list.filter((e) => e.at <= at).at(-1) ?? list[0]).item : null
  }
}

/** Whose a recorded edit is, given the other edits of that file. Pure. */
function judge(e, list, itemAt) {
  let unsure = Boolean(e.unsure)
  if (e.ms !== undefined) {
    // A command's list may name what another session changed while it ran.
    const others = list.filter((x) => x.session !== e.session && x.at >= e.at - e.ms - SLACK_MS && x.at - (x.ms ?? 0) - SLACK_MS <= e.at)
    if (others.some((x) => x.ms === undefined)) return null
    if (others.length) unsure = true
  }
  return { item: itemAt(e.session, e.at), unsure }
}

/**
 * Who edited each file since its last commit. Pure.
 * @returns {Map<string, { owners: Set<string>, maybe: Set<string>, unowned: number|null, old: boolean }>}
 * owners: items sure to have edited it; maybe: possible ones; unowned: last edit by a session without an item;
 * old: it also holds edits from before the record began.
 */
export function fileOwners(events, commits = new Map()) {
  const itemAt = sessionItems(events)
  const result = new Map()
  const entry = (file) => {
    if (!result.has(file)) result.set(file, { owners: new Set(), maybe: new Set(), unowned: null, old: false })
    return result.get(file)
  }
  const edits = new Map()
  for (const e of events) {
    for (const f of e.before ?? []) if (!(commits.get(f) - 999 > e.at)) entry(f).old = true
    if (e.file && !(commits.get(e.file) >= e.at)) edits.set(e.file, [...(edits.get(e.file) ?? []), e])
  }
  for (const [file, list] of edits) {
    const o = entry(file)
    const own = itemOfPath(file)
    if (own) {
      o.owners.add(own)
      continue
    }
    for (const e of list) {
      const j = judge(e, list, itemAt)
      if (!j) continue
      const { item, unsure } = j
      if (!item) o.unowned = Math.max(o.unowned ?? 0, e.at)
      else (unsure ? o.maybe : o.owners).add(item)
    }
    for (const i of o.owners) o.maybe.delete(i)
  }
  return result
}

// ── lines ────────────────────────────────────────────────────────────────
/** Changed blocks of a file with their owners (split.mjs), or null when no edit left a copy. */
function fileBlocks(project, file, events, head = headText(project, file)) {
  const list = events.filter((e) => e.file === file)
  const itemAt = sessionItems(events)
  const working = readText(project, file)
  if (head === null || typeof working !== "string") return null
  const steps = list.map((e) => {
    const j = judge(e, list, itemAt)
    const sure = j && !j.unsure
    return { pre: sure && e.pre ? readCopy(project, e.pre) : undefined, post: e.post ? readCopy(project, e.post) : undefined, owner: sure ? j.item : null }
  })
  // Only what follows the last edit without a copy can be replayed.
  const from = steps.findLastIndex((s) => s.post === undefined) + 1
  return from < steps.length ? blocksOf(steps.slice(from), head, working) : null
}

/**
 * Owners of the given uncommitted files. A commit can hold only some lines of a file (a split one),
 * so where edits came before a commit, the lines still uncommitted decide.
 */
function ownersIn(project, events, files) {
  const commits = commitTimes(project, events)
  const owners = fileOwners(events, commits)
  const cut = new Set(events.filter((e) => e.file && e.post && commits.get(e.file) >= e.at && !itemOfPath(e.file)).map((e) => e.file))
  for (const file of files) {
    if (!cut.has(file)) continue
    const parts = fileBlocks(project, file, events)
    if (!parts) continue
    const o = owners.get(file) ?? { owners: new Set(), maybe: new Set(), unowned: null, old: false }
    for (const p of parts) for (const i of p.owners ?? []) if (i) o.owners.add(i)
    for (const i of o.owners) o.maybe.delete(i)
    owners.set(file, o)
  }
  return owners
}

/** Keeps the text after an edit, and the one before it when the edit's hunks give it. */
function copiesOf(project, file, hunks) {
  if (GENERATED.test(file) || itemOfPath(file)) return {}
  const text = readText(project, file)
  if (text === undefined) return {}
  const before = hunks === null ? null : undo(text, hunks)
  return { post: keepCopy(project, text), ...(before === undefined ? {} : { pre: keepCopy(project, before) }) }
}

/** At session start: drops the copies of files that have been committed. */
export function tidyCopies(project) {
  if (!existsSync(join(project, STATE_DIR, "copies"))) return
  const dirty = dirtyFiles(project)
  pruneCopies(project, new Set(readRecord(project).filter((e) => dirty.has(e.file)).flatMap((e) => [e.pre, e.post])))
}

// ── hook ─────────────────────────────────────────────────────────────────
/**
 * Records the files a tool changed; returns the lines to show the agent.
 * @param hunks (absolute path) → the lines that edit changed; null: it created the file; undefined: not known
 * @param ms duration of a Bash command (undefined for Write / Edit, whose file is certain)
 */
export function recordEdits(project, { session, files, hunks = () => undefined, ms, unsure = false, now = Date.now() }) {
  if (!session) return []
  const paths = new Map(files.map((f) => [relative(project, f).split(sep).join("/"), f]))
  const rel = [...paths.keys()].filter((f) => f && !f.startsWith("../") && !f.startsWith(`${STATE_DIR}/`))
  if (!rel.length) return []
  startRecord(project, now)
  const items = new Set(rel.map(itemOfPath).filter(Boolean))
  const events = readRecord(project)
  const added = rel.map((file) => ({ at: now, session, file, ...(ms === undefined ? {} : { ms }), ...(unsure ? { unsure } : {}), ...copiesOf(project, file, hunks(paths.get(file))) }))
  // A command that touches several items (a merge, a rename) doesn't say which one the session is on.
  if (items.size === 1) {
    const [item] = items
    if (events.filter((e) => e.session === session && e.item && !e.file).at(-1)?.item !== item) added.unshift({ at: now, session, item })
  }
  const all = [...events, ...added]
  const candidates = rel.filter((f) => !GENERATED.test(f) && !itemOfPath(f) && events.some((e) => e.file === f && e.session !== session) && !events.some((e) => e.file === f && e.session === session && e.told))
  const notes = []
  if (candidates.length) {
    const mine = sessionItems(all)(session, now)
    const owners = ownersIn(project, all.filter((e) => !e.file || candidates.includes(e.file)), candidates)
    for (const file of candidates) {
      const others = [...(owners.get(file)?.owners ?? [])].filter((i) => i !== mine)
      if (!others.length) continue
      added.find((e) => e.file === file).told = true
      notes.push(`${file} (${others.map(itemName).join(", ")})`)
    }
  }
  append(project, added)
  if (!notes.length) return []
  const more = notes.length > 5 ? `, … ${notes.length - 5} more` : ""
  return [`[agent-kit] Also holds another change's uncommitted edits: ${notes.slice(0, 5).join(", ")}${more}. Keep those edits, and tell the user in one line: committing the whole file commits both.`]
}

/** `work use <id>`: this session works on that item from now on. */
export function useItem(project, item, session = process.env.CLAUDE_CODE_SESSION_ID, now = Date.now()) {
  if (!session) throw new Error("use: run it inside a Claude Code session (it sets the item of that session)")
  startRecord(project, now)
  append(project, [{ at: now, session, item }])
}

// ── report ───────────────────────────────────────────────────────────────
const quote = (s) => (/^[\w./@%+=:,-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`)

/** The exact command: literal paths, so `[id].ts` isn't read as a pattern. Pure. */
export const addCommand = (files) => `git --literal-pathspecs add -- \\\n${files.map((f) => `  ${quote(f)}`).join(" \\\n")}`

/** `{ split }` when the item's lines can be staged alone, else `{ whole }`: why not. */
function splitRow(project, { file, status }, item, events) {
  if (status === "??") return { whole: "a new file can't be split" }
  if (status[0] !== " ") return { whole: "already staged" }
  if (status[1] !== "M") return { whole: "not an edit" }
  const head = headText(project, file)
  const parts = head === null ? null : fileBlocks(project, file, events, head)
  if (!parts) return { whole: "its lines weren't recorded" }
  const split = splitFor(parts, item)
  if (!split) return { whole: `none of ${itemName(item)}'s lines are left` }
  if (split.own) return { split: { ...split, head } }
  if (!split.mixed) return { whole: "its part would be an empty file" }
  const names = (b) => [...b.owners].map((o) => (o ? itemName(o) : "nobody recorded")).sort().join(" + ")
  const shown = split.mixed.slice(0, 3).map((b) => `${b.from === b.to ? `line ${b.from}` : `lines ${b.from}-${b.to}`}: ${names(b)}`)
  return { whole: `can't be split, ${shown.join("; ")}${split.mixed.length > 3 ? `; ${split.mixed.length - 3} more` : ""}` }
}

/** Writes the patch with the item's lines of its shared files; returns its project-relative path or null. */
export function writePatch(project, item, shared) {
  const rel = `${STATE_DIR}/patches/${itemName(item)}.patch`
  const rows = shared.filter((r) => r.split)
  if (!rows.length) {
    rmSync(join(project, rel), { force: true })
    return null
  }
  const prefix = tryGit(project, ["rev-parse", "--show-prefix"]) ?? ""
  mkdirSync(join(project, STATE_DIR, "patches"), { recursive: true })
  writeFileSync(join(project, rel), rows.map((r) => buildPatch(prefix + r.file, r.split.head, r.split.own)).join(""), "latin1")
  return rel
}

/** The uncommitted files split for one item. */
export function filesOf(project, item) {
  const events = readRecord(project)
  const dirty = dirtyFiles(project)
  const owners = ownersIn(project, events, [...dirty.keys()])
  const only = []
  const shared = []
  const unassigned = []
  const rest = [] // everything that isn't only the item's
  for (const [file, status] of [...dirty].sort(([a], [b]) => a.localeCompare(b))) {
    const o = owners.get(file) ?? { owners: new Set(itemOfPath(file) ? [itemOfPath(file)] : []), maybe: new Set(), unowned: null, old: false }
    const row = { file, status, others: [...o.owners].filter((i) => i !== item), maybe: [...o.maybe], unowned: o.unowned, old: o.old }
    if (!o.owners.has(item) || row.others.length) rest.push(row)
    if (!o.owners.size) unassigned.push(row)
    else if (!o.owners.has(item)) continue
    else if (row.others.length || row.maybe.length || row.unowned) shared.push({ ...row, ...splitRow(project, row, item, events) })
    else only.push(row)
  }
  return { only, shared, unassigned, rest }
}

const day = (at) => new Date(at).toISOString().slice(0, 10)
/** Who a file that isn't only the item's belongs to. */
export const why = (r) =>
  [
    ...r.others.map(itemName),
    ...r.maybe.map((i) => `maybe ${itemName(i)}`),
    ...(r.unowned ? [`a session without a change, ${day(r.unowned)}`] : []),
    ...(r.old && !r.others.length && !r.maybe.length && !r.unowned ? ["uncommitted before files were recorded"] : []),
  ].join("; ") || "no recorded edit"

export function renderFiles(item, { only, shared, unassigned }, { all = false, patch = null } = {}) {
  const name = itemName(item)
  const out = []
  const kind = (s) => (s === "??" ? " (new)" : s.includes("D") ? " (deleted)" : "")
  const old = (r) => (r.old ? " ⚠ also holds edits from before files were recorded" : "")
  // A deletion already staged is no longer a path `git add` can find.
  const toAdd = only.filter((r) => r.status !== "D ").map((r) => r.file)
  if (!only.length) out.push(`No uncommitted file belongs only to ${name}.`)
  else {
    out.push(`# Only ${name}: ${only.length} file(s)`, ...only.map((r) => `- ${r.file}${kind(r.status)}${old(r)}`))
    if (toAdd.length) out.push("", addCommand(toAdd))
  }
  const parts = shared.filter((r) => r.split && patch)
  const whole = shared.filter((r) => !parts.includes(r))
  if (parts.length) {
    out.push("", `# Shared, only ${name}'s lines: ${parts.length} file(s)`, ...parts.map((r) => `- ${r.file} — ${r.split.count} of ${r.split.total} changed block(s); the rest: ${why(r)}`))
    out.push("", `git apply --cached ${quote(patch)}`, "", "Then commit what is staged: `git commit` without -a or file names, which would add the whole file.")
  }
  if (whole.length) out.push("", `# Shared: ${whole.length} file(s), not in the command`, ...whole.map((r) => `- ${r.file}${kind(r.status)} — also ${why(r)}${r.whole ? ` (${r.whole})` : ""}${old(r)}`))
  if (unassigned.length) {
    const shown = all ? unassigned : [...unassigned].sort((a, b) => b.maybe.includes(item) - a.maybe.includes(item)).slice(0, 20)
    out.push("", `# Unassigned: ${unassigned.length} file(s), not in the command`, ...shown.map((r) => `- ${r.file}${kind(r.status)} — ${why(r)}`))
    if (shown.length < unassigned.length) out.push(`… ${unassigned.length - shown.length} more: --all`)
  }
  return out.join("\n")
}
