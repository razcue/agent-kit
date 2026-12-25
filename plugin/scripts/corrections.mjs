#!/usr/bin/env node
// Corrections the user repeats: groups similar "don't", "never", "remove"… sentences
// from this project's local transcripts, for the `retro` skill to turn into checks.
// Reads only this project's transcripts; writes nothing but the date of the retro in .agent-kit/.
//
//   node corrections.mjs [--days 60] [--top 15]
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { STATE_DIR, findProjectDir, readJson } from "./config.mjs"
import { ownWords, words } from "./recall.mjs"
import { collectWork } from "./work.mjs"

const DAY = 86_400_000
const SIGNAL =
  /\b(don'?t|do not|never|always|no longer|remove|drop|should not|shouldn'?t|must not|avoid|no need|not needed|unnecessary|from now on|i (already )?(told|said|asked)|nunca|siempre|quita\w*|elimina\w*|no (debe|hace falta|pongas|uses|quiero)|sobra)\b/i
/** The signal words themselves, and words too common in requests to tell what a correction is about. */
const COMMON = words(
  "dont never always longer remove removed removing drop should shouldn must avoid needed unnecessary now told said asked nunca siempre quitar quita eliminar elimina debe hace falta quiero have user users will when also only some any more same like want make show field fields button page module table column columns section dialog form filter filters",
)

/** The folder Claude Code keeps a project's transcripts in. */
export const transcriptsDir = (project, home = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")) => join(home, "projects", project.replace(/[^a-zA-Z0-9]/g, "-"))

/** The prompts the user typed in one transcript: [{ at, text }]. Pure. */
export function typedPrompts(jsonl) {
  const out = []
  for (const line of jsonl.split("\n")) {
    if (!line.includes('"user"')) continue
    let o
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    if (o.type !== "user" || o.isMeta || o.isCompactSummary || o.isSidechain || o.toolUseResult) continue
    if (o.origin ? o.origin.kind !== "human" : o.rowSource) continue
    const c = o.message?.content
    if (Array.isArray(c) && c.some((x) => x?.type === "tool_result")) continue
    const text = ownWords(typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => x?.type === "text").map((x) => x.text).join("\n") : "")
    if (text.trim()) out.push({ at: Date.parse(o.timestamp) || 0, text })
  }
  return out
}

/** Sentences and list items that correct something. Pure. */
export function correctionsIn(text) {
  return text
    .split(/\n+|(?<=[.!?;])\s+|\s+-\s+/)
    .map((s) => s.replace(/^[-*\d.)\s]+/, "").replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 12 && s.length <= 400 && SIGNAL.test(s))
}

/**
 * What is corrected: the words from the signal on (a long sentence would resemble anything), with any
 * quoted text as one same word: 'remove the text "A"' and 'remove the text "B"' are one correction.
 */
const subject = (text) => text.slice(text.search(SIGNAL)).replace(/"[^"]*("|$)|«[^»]*(»|$)|“[^”]*(”|$)/g, " quotedtext ").split(/\s+/).slice(0, 16).join(" ")

/**
 * Similar corrections, made in at least two sessions, most sessions first. Pure.
 * @param found [{ session, at, text }]
 */
export function groupCorrections(found) {
  const items = found.map((f) => ({ ...f, words: new Set([...words(subject(f.text), null)].filter((w) => !COMMON.has(w))) })).filter((f) => f.words.size >= 2)
  const counts = new Map()
  for (const i of items) for (const w of i.words) counts.set(w, (counts.get(w) ?? 0) + 1)
  const weight = (w) => 1 / Math.log2(1 + counts.get(w))
  const sum = (ws) => ws.reduce((n, w) => n + weight(w), 0)
  const similar = (a, b) => {
    if (a.text === b.text) return true
    const both = [...a.words].filter((w) => b.words.has(w))
    return both.length >= 2 && sum(both) / Math.sqrt(sum([...a.words]) * sum([...b.words])) >= 0.38
  }
  const groups = []
  const left = new Set(items)
  // Each group is what resembles one sentence, not a chain of resemblances: chains end up joining everything.
  while (left.size) {
    let best = []
    for (const a of left) {
      const near = [...left].filter((b) => b === a || similar(a, b))
      if (new Set(near.map((n) => n.session)).size > new Set(best.map((n) => n.session)).size) best = [a, ...near.filter((n) => n !== a)]
    }
    const sessions = new Set(best.map((b) => b.session)).size
    if (sessions < 2) break
    for (const b of best) left.delete(b)
    const times = best.map((b) => b.at)
    groups.push({ sessions, count: best.length, first: Math.min(...times), last: Math.max(...times), examples: best.map((b) => b.text) })
  }
  return groups
}

// ── when to do a retro ───────────────────────────────────────────────────
export const RETRO_EVERY = 10
const retroFile = (project) => join(project, STATE_DIR, "retro.json")
const closedCount = (project) => collectWork(project).filter((w) => w.status === "done").length
const saveRetro = (project, state) => {
  mkdirSync(join(project, STATE_DIR), { recursive: true })
  writeFileSync(retroFile(project), JSON.stringify(state))
}

/** One line for the session context when 10 items were closed since the last retro; said once. */
export function retroNudge(project) {
  const state = readJson(retroFile(project)) ?? {}
  const closed = closedCount(project) - (state.closed ?? 0)
  if (state.told || closed < RETRO_EVERY) return null
  saveRetro(project, { ...state, told: true })
  return `${closed} work items closed since the last retro. Suggest to the user, once and when it doesn't interrupt: the \`retro\` skill turns corrections they keep repeating into checks.`
}

export function main(argv) {
  const option = (name, fallback) => Number(argv[argv.indexOf(name) + 1] || NaN) || fallback
  const days = argv.includes("--days") ? option("--days", 60) : 60
  const top = argv.includes("--top") ? option("--top", 15) : 15
  const project = findProjectDir() ?? process.cwd()
  saveRetro(project, { closed: closedCount(project), at: new Date().toISOString() })
  const dir = transcriptsDir(project)
  const since = Date.now() - days * DAY
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".jsonl") && statSync(join(dir, f)).mtimeMs > since) : []
  if (!files.length) {
    console.log(`No transcripts of this project in the last ${days} days.`)
    return 0
  }
  const found = []
  const seen = new Set() // a resumed session repeats its earlier prompts
  for (const f of files)
    for (const p of typedPrompts(readFileSync(join(dir, f), "utf8"))) {
      if (p.at < since || seen.has(`${p.at}${p.text}`)) continue
      seen.add(`${p.at}${p.text}`)
      for (const text of correctionsIn(p.text)) found.push({ session: f, at: p.at, text })
    }
  const groups = groupCorrections(found)
  console.log(`# Repeated corrections — ${files.length} session(s), last ${days} days\n`)
  if (!groups.length) console.log("None said in more than one session.")
  const day = (t) => new Date(t).toISOString().slice(0, 10)
  for (const g of groups.slice(0, top)) {
    console.log(`## ${g.count}× in ${g.sessions} sessions, ${day(g.first)} → ${day(g.last)}`)
    for (const e of [...new Set(g.examples)].slice(0, 4)) console.log(`- "${e.slice(0, 200)}"`)
    console.log("")
  }
  if (groups.length) console.log("The quotes are private: describe the correction in your own words in any file.")
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exit(main(process.argv.slice(2)))
