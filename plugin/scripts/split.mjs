#!/usr/bin/env node
// Which change each changed line of a shared file belongs to, and the patch that stages one
// change's lines. The hook keeps a copy of a file after each edit in .agent-kit/copies/; replaying
// them gives every line an owner. A line nobody recorded has none, and its file isn't split.
// Used through `work.mjs files` and `work.mjs check`. Texts are latin1 strings, so bytes survive.
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gunzipSync, gzipSync } from "node:zlib"
import { STATE_DIR } from "./config.mjs"

export const COPIES = "copies"
const MAX_FILE = 1024 * 1024
const MAX_COPIES = 200 * 1024 * 1024
/** Copy name of "there was no file". */
const NONE = "-"
const NEVER_COPIED = /(^|\/)(\.env[^/]*|[^/]*\.(pem|key|p12|pfx))$/i

const bytes = (s) => Buffer.from(s, "utf8").toString("latin1")
const linesOf = (text) => text?.match(/[^\n]*\n|[^\n]+$/g) ?? []
const bare = (line) => line.replace(/\r?\n?$/, "")

// ── copies ───────────────────────────────────────────────────────────────
const copyFile = (project, name) => join(project, STATE_DIR, COPIES, `${name}.gz`)

/** Content of a project file as a latin1 string; null: no file; undefined: not one to copy. */
export function readText(project, file) {
  if (NEVER_COPIED.test(file)) return undefined
  const path = join(project, file)
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (!stat) return null
  if (!stat.isFile() || stat.size > MAX_FILE) return undefined
  const text = readFileSync(path, "latin1")
  return text.includes("\0") ? undefined : text
}

export function keepCopy(project, text) {
  if (text === null) return NONE
  const name = createHash("sha1").update(text, "latin1").digest("hex")
  const file = copyFile(project, name)
  if (!existsSync(file)) {
    mkdirSync(join(project, STATE_DIR, COPIES), { recursive: true })
    writeFileSync(file, gzipSync(Buffer.from(text, "latin1")))
  }
  return name
}

export function readCopy(project, name) {
  if (name === NONE) return null
  try {
    return gunzipSync(readFileSync(copyFile(project, name))).toString("latin1")
  } catch {
    return undefined
  }
}

/** Deletes the copies no uncommitted file needs; over the size cap, the oldest too. */
export function pruneCopies(project, needed, now = Date.now()) {
  const dir = join(project, STATE_DIR, COPIES)
  if (!existsSync(dir)) return
  const kept = []
  for (const f of readdirSync(dir)) {
    const s = statSync(join(dir, f), { throwIfNoEntry: false })
    if (!s) continue
    // Another session's hook may have written it before its record line.
    if (needed.has(f.replace(/\.gz$/, "")) || now - s.mtimeMs < 600_000) kept.push({ f, size: s.size, at: s.mtimeMs })
    else rmSync(join(dir, f), { force: true })
  }
  let total = kept.reduce((n, k) => n + k.size, 0)
  for (const k of kept.sort((a, b) => a.at - b.at)) {
    if (total <= MAX_COPIES) break
    rmSync(join(dir, k.f), { force: true })
    total -= k.size
  }
}

/** The text before an edit, from the text after it and the edit's hunks; undefined when they don't fit. Pure. */
export function undo(after, hunks) {
  if (!Array.isArray(hunks) || !hunks.length || after === null) return undefined
  const lines = linesOf(after)
  const eol = lines[0]?.endsWith("\r\n") ? "\r\n" : "\n"
  for (const h of [...hunks].sort((a, b) => b.newStart - a.newStart)) {
    const rows = (h.lines ?? []).filter((l) => !l.startsWith("\\")).map((l) => [l[0], bytes(l.slice(1)).replace(/\r$/, "")])
    const now = rows.filter(([c]) => c !== "-")
    // A hunk without new lines names the line before it.
    const at = now.length ? h.newStart - 1 : h.newStart
    const old = lines.slice(at, at + now.length)
    if (at < 0 || old.length !== now.length || old.some((l, i) => bare(l) !== now[i][1])) return undefined
    let i = 0
    const back = rows.flatMap(([c, text]) => (c === "+" ? (i++, []) : c === "-" ? [text + eol] : [old[i++]]))
    if (at + now.length === lines.length && back.length && old.length && !old.at(-1).endsWith("\n")) back.push(bare(back.pop()))
    lines.splice(at, now.length, ...back)
  }
  return lines.join("")
}

// ── differences ──────────────────────────────────────────────────────────
/** `git diff --no-index` between two texts: reads no repository, ignores the user's diff settings. */
function rawDiff(before, after, context) {
  const dir = mkdtempSync(join(tmpdir(), "ak-diff-"))
  try {
    writeFileSync(join(dir, "a"), before, "latin1")
    writeFileSync(join(dir, "b"), after, "latin1")
    const r = spawnSync("git", ["-c", "core.autocrlf=false", "-c", "core.safecrlf=false", "diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color", "--text", "--diff-algorithm=histogram", `-U${context}`, "--inter-hunk-context=0", "a", "b"], { cwd: dir, encoding: "latin1", maxBuffer: 64 * 1024 * 1024 })
    if (r.status !== 0 && r.status !== 1) throw new Error(`git diff failed: ${r.stderr || r.error?.message}`)
    return r.stdout
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** [{ a, aLen, b, bLen }] with 0-based starts. */
function changes(before, after) {
  if (before === after) return []
  return [...rawDiff(before, after, 0).matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map(([, a, al = "1", b, bl = "1"]) => ({
    a: +al ? a - 1 : +a, aLen: +al, b: +bl ? b - 1 : +b, bLen: +bl,
  }))
}

/** The patch that turns `before` into `after` for a literal repository path. */
export function buildPatch(file, before, after) {
  if (before === after) throw new Error(`no difference in ${file}`)
  const out = rawDiff(before, after, 3)
  const name = bytes(file)
  const q = (p) => (/["\\\x00-\x1f]/.test(p) ? `"${p.replace(/["\\]/g, "\\$&").replace(/[\x00-\x1f]/g, (c) => `\\${c.charCodeAt(0).toString(8).padStart(3, "0")}`)}"` : p)
  // git ends a path with a tab when it has spaces.
  const end = /\s/.test(file) ? "\t" : ""
  return `diff --git ${q(`a/${name}`)} ${q(`b/${name}`)}\n--- ${q(`a/${name}`)}${end}\n+++ ${q(`b/${name}`)}${end}\n${out.slice(out.indexOf("\n@@ ") + 1)}`
}

// ── owners of lines ──────────────────────────────────────────────────────
// A line is { text, by, del }: `by` who added it (undefined: it was there), `del` who removed it
// (undefined: it is there). null stands for nobody known.
const live = (n) => n.del === undefined
const textOf = (nodes) => nodes.filter(live).map((n) => n.text).join("")
const fresh = (text) => linesOf(text).map((t) => ({ text: t }))

function edit(nodes, text, owner) {
  const list = changes(textOf(nodes), text)
  if (!list.length) return nodes
  const next = linesOf(text)
  const out = []
  let line = 0
  let k = 0
  const insert = () => {
    const c = list[k++]
    for (const t of next.slice(c.b, c.b + c.bLen)) out.push({ text: t, by: owner })
  }
  for (const n of nodes) {
    if (!live(n)) {
      out.push(n)
      continue
    }
    while (k < list.length && line === list[k].a + list[k].aLen) insert()
    const c = list[k]
    if (c && line >= c.a && line < c.a + c.aLen) {
      // What the same change added and removed leaves no trace.
      if (n.by === undefined || n.by !== owner) out.push({ ...n, del: owner })
    } else out.push(n)
    line++
  }
  while (k < list.length) insert()
  return out
}

/** The same lines seen from another starting text (the last commit). */
function rebase(nodes, head) {
  const at = nodes.flatMap((n, i) => (live(n) ? [i] : []))
  const heads = linesOf(head)
  const out = []
  let l = 0
  for (const c of [...changes(head, textOf(nodes)), null]) {
    for (; l < (c ? c.b : at.length); l++) out.push({ text: nodes[at[l]].text })
    if (!c) break
    const gone = nodes.slice(l ? at[l - 1] + 1 : 0, at[l + c.bLen] ?? nodes.length).filter((n) => !live(n))
    for (const text of heads.slice(c.a, c.a + c.aLen)) {
      const i = gone.findIndex((n) => n.text === text)
      out.push({ text, del: i === -1 ? null : gone.splice(i, 1)[0].del })
    }
    // Lines one change added and another replaced: the block belongs to both.
    out.push(...gone.filter((n) => n.by !== undefined))
    for (const end = l + c.bLen; l < end; l++) out.push({ text: nodes[at[l]].text, by: nodes[at[l]].by ?? null })
  }
  return out
}

/**
 * The changed blocks between the last commit and the working text, with their owners.
 * @param steps edits in order: { pre, post, owner }; texts, null (no file) or undefined (unknown)
 * @returns {{ from: number, to: number, owners: Set<string|null>, before: string, after: string }[] & unchanged strings}
 */
export function blocksOf(steps, head, working) {
  const same = steps.findLastIndex((s) => s.post === head)
  const list = steps.slice(same + 1)
  const first = list[0]
  const near = (a, b) => typeof a === "string" && typeof b === "string" && a !== b && bare(a) === bare(b)
  let start = same >= 0 ? head : first?.pre === undefined || near(first.pre, head) ? head : first.pre
  let nodes = fresh(start)
  for (const s of list) {
    // Hunks don't say whether the last line had a line break: a difference only there isn't an edit.
    if (s.pre !== undefined && !near(s.pre, textOf(nodes))) nodes = edit(nodes, s.pre ?? "", null)
    if (s.post !== undefined) nodes = edit(nodes, s.post ?? "", s.pre === undefined ? null : s.owner)
  }
  nodes = edit(nodes, working, null)
  if (start !== head) nodes = rebase(nodes, head)
  const parts = []
  let run = []
  let line = 1
  const close = () => {
    if (!run.length) return
    const before = run.filter((n) => n.by === undefined).map((n) => n.text).join("")
    const after = textOf(run)
    const count = run.filter(live).length
    const owners = new Set(run.flatMap((n) => [...(n.by !== undefined ? [n.by] : []), ...(n.del !== undefined ? [n.del] : [])]))
    parts.push(before === after ? before : { from: line, to: line + Math.max(count, 1) - 1, owners, before, after })
    line += count
    run = []
  }
  for (const n of nodes) {
    if (n.by === undefined && live(n)) {
      close()
      parts.push(n.text)
      line++
    } else run.push(n)
  }
  close()
  return parts
}

/**
 * One item's part of a file.
 * @returns {{ own: string, count: number, total: number } | { mixed: object[] } | null} null: none of its lines are left
 */
export function splitFor(parts, item) {
  const blocks = parts.filter((p) => typeof p !== "string")
  const mixed = blocks.filter((b) => b.owners.size > 1 || b.owners.has(null))
  if (mixed.length) return { mixed }
  const mine = blocks.filter((b) => b.owners.has(item))
  if (!mine.length) return null
  return { own: parts.map((p) => (typeof p === "string" ? p : mine.includes(p) ? p.after : p.before)).join(""), count: mine.length, total: blocks.length }
}

/** Content of a file in the last commit; null: not there. */
export function headText(project, file) {
  const r = spawnSync("git", ["-C", project, "show", `HEAD:./${file}`], { encoding: "latin1", maxBuffer: 64 * 1024 * 1024 })
  return r.status === 0 ? r.stdout : null
}
