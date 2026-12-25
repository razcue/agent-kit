#!/usr/bin/env node
// UserPromptSubmit hook: adds one-line pointers to the knowledge entries that clearly
// match the prompt (at most 3, each once per session). Word matching only, no model call.
// Silent without a clear match; never blocks a prompt.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { STATE_DIR, findProjectDir, hookLog, readJson } from "./config.mjs"
import { collect } from "./knowledge.mjs"

export const MAX_POINTERS = 3
// Tuned by replaying five weeks of real prompts: below this the matches were mostly wrong.
const MIN_SCORE = 2.2
/** A second or third pointer this much weaker than the best one is noise. */
const MIN_SHARE = 0.5
const STATE = "recall.json"
const KEEP_SESSIONS = 30

// English and Spanish words that say nothing about the subject.
const STOP = new Set(
  `the and for with that this from have has had are was were will would can could should not but you your our their them they all any some more most
  when what which who how why where there here then than also only just like need want make made does done use used using let lets get gets got put see show shows
  add added adding change changes changed fix fixed fixes check create new old now still even about into over after before same other each every one two three first last
  please yes okay continue again instead because work working works file files page pages code project app data list item items value values
  dev prod production sql migration migrations script scripts run running ran result results test tests testing error errors failed query apply applied merge mark message messages
  specs spec proposal approved browser claude agent kit column columns table button dialog form module open close closed give time day date user users problem issue instead text
  field name number type status option options default required first second third section view views back left right long short different main general example urgent wrong
  que los las del una uno unos unas por para con sin sobre entre como pero mas más esta este esto estos estas ese esa eso son ser fue hay tiene tienen debe deben puede pueden
  cuando donde cada todo todos toda todas solo sólo tambien también desde hasta muy nuevo nueva hacer hace dar ver`.split(/\s+/).map((w) => w.normalize("NFD").replace(/\p{M}/gu, "")),
)

/** Words of a text without accents, case or plural endings; `stop: null` keeps the common ones. Pure. */
export function words(text, stop = STOP) {
  const plain = String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  return new Set((plain.match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !stop?.has(w) && !/^\d+$/.test(w)).map((w) => (w.length > 4 ? w.replace(/(?<=[^aeiou])es$|s$/, "") : w)))
}

/** The user's own words, or "" when the prompt isn't theirs (notifications, other sessions, command output). Pure. */
export function ownWords(prompt) {
  const text = String(prompt ?? "").trim()
  if (/^<(?!pasted_content|ide_)[a-z][\w-]*[\s>]/.test(text) || /^Another Claude session sent/i.test(text)) return ""
  return text.replace(/<(pasted_content|ide_\w+)\b[\s\S]*?(<\/\1[^>]*>|$)/g, " ").replace(/```[\s\S]*?(```|$)/g, " ").replace(/https?:\/\/\S+/g, " ")
}

/**
 * Entries that clearly match, best first. Pure.
 * Clear: two different words, at least one of them in the name or tags and together covering half of
 * the name; or one word of the name or tags that almost no other entry has.
 */
export function matches(prompt, entries) {
  const asked = words(ownWords(prompt))
  if (!asked.size) return []
  const docs = entries.map((e) => ({ e, name: words(e.name), head: words(`${e.name} ${e.tags.join(" ")}`), summary: words(e.summary) }))
  const inEntries = new Map()
  for (const d of docs) for (const w of new Set([...d.head, ...d.summary])) inEntries.set(w, (inEntries.get(w) ?? 0) + 1)
  const rarity = (w) => Math.log((docs.length + 1) / inEntries.get(w)) / Math.log(docs.length + 1) // 0–1, whatever the size of the base
  const scored = []
  for (const d of docs) {
    const head = [...d.head].filter((w) => asked.has(w))
    if (!head.length) continue
    const summary = [...d.summary].filter((w) => asked.has(w) && !d.head.has(w))
    const covered = [...d.name].filter((w) => asked.has(w)).length / Math.max(1, d.name.size)
    const clear = head.length + summary.length >= 2 ? covered >= 0.5 || head.length >= 2 : inEntries.get(head[0]) <= 2
    if (clear) scored.push({ e: d.e, score: (2 * head.reduce((n, w) => n + rarity(w), 0) + summary.reduce((n, w) => n + rarity(w), 0)) * (0.5 + covered) })
  }
  scored.sort((a, b) => b.score - a.score)
  return scored.filter((s) => s.score >= Math.max(MIN_SCORE, scored[0].score * MIN_SHARE))
}

// ── once per session ─────────────────────────────────────────────────────
const stateFile = (project) => join(project, STATE_DIR, STATE)
const readState = (project) => {
  const s = readJson(stateFile(project))
  return s && typeof s === "object" && !Array.isArray(s) ? s : {}
}
function writeState(project, state) {
  mkdirSync(join(project, STATE_DIR), { recursive: true })
  writeFileSync(stateFile(project), JSON.stringify(Object.fromEntries(Object.entries(state).slice(-KEEP_SESSIONS))))
}

/** After a compaction the pointers are gone from the context, so they may be shown again. */
export function forgetSession(project, session) {
  const state = readState(project)
  if (!session || !state[session]) return
  delete state[session]
  writeState(project, state)
}

export function pointers(project, session, prompt, entries) {
  const state = readState(project)
  const told = new Set(session ? state[session] : [])
  const hits = matches(prompt, entries).map((m) => m.e).slice(0, MAX_POINTERS).filter((e) => !told.has(`${e.scope}/${e.name}`))
  if (!hits.length) return ""
  if (session) {
    delete state[session] // newest last: the oldest sessions are dropped first
    writeState(project, { ...state, [session]: [...told, ...hits.map((e) => `${e.scope}/${e.name}`)] })
  }
  return [`[agent-kit] Knowledge that may apply; open what is relevant:`, ...hits.map((e) => `- ${e.path} — ${String(e.summary).slice(0, 160)}`)].join("\n")
}

function main() {
  try {
    const input = JSON.parse(readFileSync(0, "utf8"))
    const project = findProjectDir(input.cwd || undefined)
    hookLog("UserPromptSubmit", `project=${project}`)
    if (!project) return
    const entries = collect(undefined, { tolerant: true }).filter((e) => e.status === "active")
    const text = pointers(project, input.session_id, input.prompt, entries)
    if (text) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: text } }))
  } catch (e) {
    hookLog("UserPromptSubmit", `error: ${e.message}`)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main()
