#!/usr/bin/env node
// SessionStart hook: injects the project profile (voice, language, git flow,
// method, work lanes), a compact knowledge index and the script index.
// Silent outside agent-kit projects.
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { STATE_DIR, compareVersions, findProjectDir, globalKnowledge, hookLog, pluginVersion, readProject } from "./config.mjs"
import { collect } from "./knowledge.mjs"
import { collectScripts } from "./scripts.mjs"
import { retroNudge } from "./corrections.mjs"
import { forgetSession } from "./recall.mjs"
import { ACTIVE, collectWork } from "./work.mjs"
import { tryGit } from "./changes.mjs"
import { startRecord, tidyCopies } from "./files.mjs"
import { checkpointName } from "./checkpoint.mjs"
import { livingSpecs, parseSpec } from "./specs.mjs"

// Claude Code caps a hook's additionalContext at 10,000 characters; stay under it.
export const CONTEXT_LIMIT = 9_500
const clip = (text, n = 160) => (text.length > n ? `${text.slice(0, n - 1)}…` : text)

/** Project scopes up to this size show every summary; larger ones a count and their pinned entries. */
export const SMALL_SCOPE = 10

/**
 * Renders the session context within `limit` characters. A large project scope shows its count and the
 * entries marked `pin: true`; the UserPromptSubmit hook (recall.mjs) brings the others when they matter.
 * When too long it collapses, in order: global groups to a count (largest first), the scripts list,
 * small project scopes to count + pinned (`business` last), then pinned entries to names.
 */
export function renderContext({ head, groups, scriptsHead, scripts }, limit = CONTEXT_LIMIT) {
  const own = groups.filter((g) => g.origin !== "global")
  const shown = new Map(groups.map((g) => [g.key, g.origin === "global" || g.items.length <= SMALL_SCOPE ? "summaries" : "pinned"]))
  let scriptsOpen = true
  const line = (e) => `- ${e.name} — ${clip(e.summary)}`
  const group = (g) => {
    const mode = shown.get(g.key)
    if (mode === "summaries") return [`### ${g.key}`, ...g.items.map(line)]
    const pinned = mode === "count" ? [] : g.items.filter((e) => e.pin)
    const title = `### ${g.key} — ${g.items.length} entries (use find)`
    if (!pinned.length) return [title]
    return mode === "pinned" ? [`${title}; pinned:`, ...pinned.map(line)] : [`${title}; pinned: ${pinned.map((e) => e.name).join(", ")}`]
  }
  const render = () =>
    [
      ...head,
      ...(groups.length ? [] : ["_(no entries yet)_"]),
      ...groups.flatMap(group),
      "",
      ...scriptsHead,
      ...(scripts.length === 0
        ? ["_(no scripts yet)_"]
        : scriptsOpen
          ? scripts.map((s) => `- ${s.origin}/${s.name} — ${clip(s.summary || "(undocumented)")}`)
          : [`- ${scripts.length} scripts (use find)`]),
    ].join("\n")
  const bySize = (list) => [...list].sort((a, b) => b.items.length - a.items.length)
  const isBusiness = (g) => g.key === "project/business"
  const businessLast = [...bySize(own.filter((g) => !isBusiness(g))), ...own.filter(isBusiness)]
  const steps = [
    ...bySize(groups.filter((g) => g.origin === "global")).map((g) => () => shown.set(g.key, "count")),
    () => (scriptsOpen = false),
    ...businessLast.filter((g) => shown.get(g.key) === "summaries").map((g) => () => shown.set(g.key, "pinned")),
    ...businessLast.map((g) => () => shown.set(g.key, "pinned names")),
  ]
  let text = render()
  for (const step of steps) {
    if (text.length <= limit) break
    step()
    text = render()
  }
  const note = "\n… (context truncated — use knowledge.mjs find / scripts.mjs find)"
  return text.length <= limit ? text : text.slice(0, limit - note.length) + note
}
const STACK = {
  "nuxt-supabase": "Nuxt 4 + shadcn-vue + Tailwind v4 + Supabase monorepo (`stack-nuxt-supabase` skill)",
  "nuxt-content-site": "one Nuxt static site with Markdown pages in content/ (global knowledge `nuxt-content-site`)",
}

/** One line when the plugin is newer than the project's setup, else null. */
export function driftNotice(projectVersion, plugin) {
  if (!plugin || !projectVersion || compareVersions(plugin, projectVersion) <= 0) return null
  return `agent-kit ${plugin} is newer than this project's setup (${projectVersion}). Suggest to the user, once: run the agent-kit CLI's \`upgrade\` command, npm package @razcue/agent-kit version ${plugin} (asks only new questions, shows what's new).`
}

/** "Where we left off": the current branch's checkpoint (else the latest) + active work + parked work. */
export function resumeSection(dir, now = Date.now(), branch = tryGit(dir, ["rev-parse", "--abbrev-ref", "HEAD"])) {
  const out = []
  const own = join(dir, STATE_DIR, "checkpoints", checkpointName(branch))
  const file = branch && existsSync(own) ? own : join(dir, STATE_DIR, "checkpoint.json")
  if (existsSync(file)) {
    try {
      const c = JSON.parse(readFileSync(file, "utf8"))
      const mins = Math.round((now - Date.parse(c.at)) / 60_000)
      const ago = mins < 90 ? `${mins} min` : mins < 2880 ? `${Math.round(mins / 60)} h` : `${Math.round(mins / 1440)} days`
      out.push(
        `Last session ended ${ago} ago on \`${c.branch}\` (${c.head ?? "no commits"}), ${c.changedCount} uncommitted file(s)${c.changed?.length ? `: ${c.changed.slice(0, 8).join(", ")}${c.changedCount > 8 ? ", …" : ""}` : ""}.`,
      )
    } catch {
      /* unreadable checkpoint: skip */
    }
  }
  for (const w of collectWork(dir).filter((w) => ACTIVE.has(w.status)))
    out.push(`- ${w.kind} \`${w.path}\` — ${w.status}${w.total ? `, ${w.done}/${w.total} tasks` : ""}${w.next ? `; next: ${w.next}` : ""}`)
  const parked = parkedSection(dir, branch)
  if (!out.length && !parked.length) return []
  return ["## Resume", ...out, ...parked, "If the user's request continues this work, pick up from the next task; parked work comes back with `work.mjs resume <id | words>`.", ""]
}

/** Parked items: the current branch's first, then the others with their branch; at most 8. */
export function parkedSection(dir, branch, max = 8) {
  const parked = collectWork(dir).filter((w) => w.status === "parked")
  if (!parked.length) return []
  const sorted = [...parked.filter((w) => w.branch === branch), ...parked.filter((w) => w.branch !== branch)]
  const lines = sorted
    .slice(0, max)
    .map((w) => `- ${w.kind} \`${w.id}\`${w.branch && w.branch !== branch ? ` (${w.branch})` : ""}${w.next ? `; next: ${w.next}` : ""}${w.note ? ` — ${w.note}` : ""}`)
  if (sorted.length > max) lines.push(`… ${sorted.length - max} more: \`agent-kit work status\``)
  return ["Parked:", ...lines]
}

/** After a compaction (SessionStart source "compact"): one line suggesting a fresh session. */
export function compactNudge(dir, source) {
  if (source !== "compact") return null
  const active = collectWork(dir).filter((w) => ACTIVE.has(w.status))
  const what = active.length ? ` (${active.map((w) => `${w.kind} ${w.id}`).join(", ")})` : ""
  return `The conversation was just compacted. Suggest to the user, once: the work state is saved in work/${what}, so a fresh session (\`/clear\`) continues from it with a smaller context.`
}

/** One line naming the living specs (never their content), or null when there are none. */
export function specsSummary(dir, max = 15) {
  const specs = livingSpecs(dir).map((s) => `${s.cap} (${parseSpec(s.text).requirements.length})`)
  if (!specs.length) return null
  const list = specs.length > max ? `${specs.slice(0, max).join(", ")}, … ${specs.length - max} more` : specs.join(", ")
  return `Living specs (requirements): ${list}.`
}

/** One line describing the project's QA setup (checklist, test data), or null when both are off. */
export function qaLine(qa) {
  if (!qa || (!qa.checklist && !qa.testData)) return null
  const parts = []
  if (qa.checklist) parts.push("checklist `work/qa/` (`qa.mjs sync`)")
  if (qa.testData) parts.push(`test data \`${qa.testDataDir ?? "supabase/test-data"}/\` (prefix \`${qa.testPrefix ?? "TEST_"}\`, @fixture tags; stack skill references/test-data.md)`)
  return `QA: ${parts.join("; ")}.`
}

const VOICE = {
  technical: "The user is an experienced web developer: be concise and technical.",
  "non-technical": [
    "The user is NOT a developer. Use plain everyday words; explain any unavoidable technical term in a few words.",
    "Never ask them to choose technologies, libraries or architecture: decide with the project stack and knowledge, and state the decision in one plain sentence.",
    "Ask about goals, content and look, not implementation. After each change say what they will see and how to check it.",
    "Before anything risky or hard to undo, explain the consequence simply and ask first.",
  ].join("\n"),
}

const LANGUAGE = {
  en: "Reply in English.",
  es: "Reply in Spanish. Keep code, identifiers, file names and commit messages in English.",
}

const METHOD = {
  "sdd-tdd":
    "Method: SDD + TDD — tests first (`tdd` skill): a failing test before each behaviour change, done only when it passes; preflight blocks changed logic without a test.",
  sdd: "Method: SDD — verify every scenario with a test or a reproducible check; tests are written where logic warrants them.",
}

const GIT = {
  "read-only": "read-only for agents — never run git commands that change the repo; the user runs them",
  trunk: "trunk — commit on the main branch; no force-push or hard reset",
  pr: "branches + pull requests — never commit or push on main/master; work on a feature branch",
}

function main() {
  let input = {}
  try {
    input = JSON.parse(readFileSync(0, "utf8") || "{}")
  } catch {
    /* no or bad input: a normal start */
  }
  const dir = findProjectDir()
  hookLog("SessionStart", dir ?? "(no project)")
  const project = readProject(dir)
  if (!project) return

  try {
    startRecord(dir)
    tidyCopies(dir)
  } catch {
    /* the record is optional */
  }
  const out = [
    `# agent-kit · ${project.name}`,
    "",
    VOICE[project.technicalLevel] ?? VOICE.technical,
    LANGUAGE[project.language] ?? LANGUAGE.en,
    `Git flow: ${GIT[project.gitFlow] ?? project.gitFlow} (enforced by a hook).`,
    METHOD[project.methodology] ?? METHOD.sdd,
    project.commitConvention === "conventional"
      ? "Commits: Conventional Commits (`type(scope): subject`, ≤ 72 chars), checked by commitlint — use the `commit-conventional` skill; never `--no-verify`."
      : "Commits: the project's own style — use the `commit-free` skill; never `--no-verify`.",
    ...(STACK[project.stack] ? [`Stack: ${STACK[project.stack]}.`] : []),
    ...[driftNotice(project.kitVersion, pluginVersion())].filter(Boolean),
    "",
    "Work lanes — name the lane before starting:",
    "- Answer: questions and exploration, read-only.",
    "- Fast-track (`feature` skill): ≤3 files and no schema, permission or money change.",
    "- Spec (`spec` skill): anything bigger or riskier; the user approves the change (proposal + delta specs) before code.",
    "Living specs (`work/specs/`) are the source of truth; notation and tools in the `spec` skill.",
    ...[specsSummary(dir), qaLine(project.qa)].filter(Boolean),
    "",
  ]

  out.push(...resumeSection(dir))
  if (input?.source === "compact") forgetSession(dir, input.session_id)
  const nudge = compactNudge(dir, input?.source)
  if (nudge) out.push(nudge, "")
  try {
    const retro = retroNudge(dir)
    if (retro) out.push(retro, "")
  } catch {
    /* only a suggestion */
  }

  const entries = collect().filter((e) => e.status === "active" || e.status === "proposed")
  const g = globalKnowledge()
  const finder = join(import.meta.dirname, "knowledge.mjs")
  out.push(
    "## Knowledge index",
    `Open an entry only when relevant. Project entries: \`.knowledge/<scope>/<name>.md\`; global: \`${g?.dir ?? "(not configured)"}/<scope>/<name>.md\`.`,
    `Search: \`node "${finder}" find <words> [--body]\` (agent-kit scripts folder: \`${import.meta.dirname}\`). Record facts with the \`knowledge\` skill, decisions with \`decide\`.`,
    "",
  )
  const groups = new Map()
  for (const e of entries) {
    const key = `${e.origin}/${e.scope}`
    if (!groups.has(key)) groups.set(key, { key, origin: e.origin, items: [] })
    groups.get(key).items.push(e)
  }
  const scripts = collectScripts(dir, { scratch: false }).filter((s) => s.origin !== "library" || s.documented)
  const text = renderContext({
    head: out,
    groups: [...groups.values()],
    scriptsHead: [
      "## Scripts",
      `Before writing a script use the \`scripts\` skill (search first: \`node "${join(import.meta.dirname, "scripts.mjs")}" find <words>\`). Run with \`scripts.mjs run <name>\`.`,
    ],
    scripts,
  })
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } }))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main()
