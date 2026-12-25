#!/usr/bin/env node
// Which uncommitted files belong to which work item, so several changes can share
// one working tree. The PostToolUse hook records each edit in .agent-kit/files.jsonl;
// this only reads git and that record. Used through `work.mjs files` and `work.mjs use`.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { git, repoRoot, tryGit } from "./changes.mjs"
import { STATE_DIR } from "./config.mjs"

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
      let unsure = e.unsure
      if (e.ms !== undefined) {
        // A command's list may name what another session changed while it ran.
        const others = list.filter((x) => x.session !== e.session && x.at >= e.at - e.ms - SLACK_MS && x.at - (x.ms ?? 0) - SLACK_MS <= e.at)
        if (others.some((x) => x.ms === undefined)) continue
        if (others.length) unsure = true
      }
      const item = itemAt(e.session, e.at)
      if (!item) o.unowned = Math.max(o.unowned ?? 0, e.at)
      else (unsure ? o.maybe : o.owners).add(item)
    }
    for (const i of o.owners) o.maybe.delete(i)
  }
  return result
}

// ── hook ─────────────────────────────────────────────────────────────────
/**
 * Records the files a tool changed; returns the lines to show the agent.
 * @param ms duration of a Bash command (undefined for Write / Edit, whose file is certain)
 */
export function recordEdits(project, { session, files, ms, unsure = false, now = Date.now() }) {
  if (!session) return []
  const rel = [...new Set(files.map((f) => relative(project, f).split(sep).join("/")))].filter((f) => f && !f.startsWith("../") && !f.startsWith(`${STATE_DIR}/`))
  if (!rel.length) return []
  startRecord(project, now)
  const items = new Set(rel.map(itemOfPath).filter(Boolean))
  const events = readRecord(project)
  const added = rel.map((file) => ({ at: now, session, file, ...(ms === undefined ? {} : { ms }), ...(unsure ? { unsure } : {}) }))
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
    const owners = fileOwners(all.filter((e) => !e.file || candidates.includes(e.file)), commitTimes(project, all))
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
  return [`[agent-kit] Also holds another change's uncommitted edits: ${notes.slice(0, 5).join(", ")}${more}. Keep those edits, and tell the user in one line: committing the file commits both.`]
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

/** The uncommitted files split for one item. */
export function filesOf(project, item) {
  const events = readRecord(project)
  const owners = fileOwners(events, commitTimes(project, events))
  const only = []
  const shared = []
  const unassigned = []
  for (const [file, status] of [...dirtyFiles(project)].sort(([a], [b]) => a.localeCompare(b))) {
    const o = owners.get(file) ?? { owners: new Set(itemOfPath(file) ? [itemOfPath(file)] : []), maybe: new Set(), unowned: null, old: false }
    const row = { file, status, others: [...o.owners].filter((i) => i !== item), maybe: [...o.maybe], unowned: o.unowned, old: o.old }
    if (!o.owners.size) unassigned.push(row)
    else if (!o.owners.has(item)) continue
    else if (row.others.length || row.maybe.length || row.unowned) shared.push(row)
    else only.push(row)
  }
  return { only, shared, unassigned }
}

const day = (at) => new Date(at).toISOString().slice(0, 10)
const why = (r) =>
  [
    ...r.others.map(itemName),
    ...r.maybe.map((i) => `maybe ${itemName(i)}`),
    ...(r.unowned ? [`a session without a change, ${day(r.unowned)}`] : []),
    ...(r.old && !r.others.length && !r.maybe.length && !r.unowned ? ["uncommitted before files were recorded"] : []),
  ].join("; ") || "no recorded edit"

export function renderFiles(item, { only, shared, unassigned }, { all = false } = {}) {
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
  if (shared.length) out.push("", `# Shared: ${shared.length} file(s), not in the command`, ...shared.map((r) => `- ${r.file}${kind(r.status)} — also ${why(r)}${old(r)}`))
  if (unassigned.length) {
    const shown = all ? unassigned : [...unassigned].sort((a, b) => b.maybe.includes(item) - a.maybe.includes(item)).slice(0, 20)
    out.push("", `# Unassigned: ${unassigned.length} file(s), not in the command`, ...shown.map((r) => `- ${r.file}${kind(r.status)} — ${why(r)}`))
    if (shown.length < unassigned.length) out.push(`… ${unassigned.length - shown.length} more: --all`)
  }
  return out.join("\n")
}
