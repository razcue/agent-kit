#!/usr/bin/env node
// PostToolUse hook (Write, Edit, Bash): reminds the agent when it wrote a script
// where it will be lost, or a knowledge entry that isn't valid, and records the
// project scripts a Bash command ran and which work item each edited file belongs to.
// Never blocks; silent when all is well.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"
import { tryGit } from "./changes.mjs"
import { STATE_DIR, findProjectDir, globalLibrary, hookLog } from "./config.mjs"
import { recordEdits } from "./files.mjs"
import { dropPrefixes, splitSegments, tokenize } from "./git-guard.mjs"
import { writtenEntryProblems } from "./knowledge.mjs"
import { SCRIPT_EXT } from "./scripts.mjs"

/** Inside STATE_DIR: one JSON line per script run directly (`node scripts/x.mjs`). */
export const USAGE_FILE = "usage.jsonl"
const TEST_FILE = /\.(test|spec)\.\w+$/

/** Why `file` is a stray script, or null. Pure, for tests. */
export function strayReason(file, project, libraryDir) {
  if (!SCRIPT_EXT.test(file) || TEST_FILE.test(file) || /\.config\.\w+$/.test(file)) return null
  if (libraryDir && file.startsWith(libraryDir + sep)) return null
  const rel = relative(project, file)
  if (rel.startsWith("..")) return "outside the project"
  if (rel.startsWith(`scripts${sep}`) || rel.startsWith(`${STATE_DIR}${sep}scratch${sep}`)) return null
  if (dirname(rel) === ".") return "at the project root"
  if (rel.split(sep).some((p) => /^(tmp|temp|scratch|playground)$/i.test(p))) return "in a temporary folder"
  return null
}

/**
 * Files a Bash command changed, from `tool_response.bashEditDiff` (Claude Code ≥ 2.1.269, beta,
 * best effort: absent for ignored files, files outside the repository, or when recording is off).
 */
export function bashFiles(response, field = "changedFiles") {
  const list = response?.bashEditDiff?.[field]
  return Array.isArray(list) ? list.filter((f) => typeof f === "string") : []
}

/**
 * (path) → the lines this tool call changed in it: hunks, null when it created the file, undefined
 * when Claude Code didn't say (at most 5 files per command).
 */
export function hunksIn(response, bash) {
  if (!bash) return () => (response?.type === "create" ? null : (response?.structuredPatch ?? undefined))
  const files = response?.bashEditDiff?.files
  return (path) => {
    const f = Array.isArray(files) ? files.find((x) => x?.filePath === path) : null
    return !f || f.deleted ? undefined : f.created ? null : f.hunks
  }
}

const INTERPRETER = /^(node|bash|sh|python3?|tsx(@[\w.-]+)?)$/
const INLINE = new Set(["-e", "--eval", "-p", "--print", "-c", "-m"])

/** Scripts of scripts/ and scratch/ that a command runs directly (project-relative). Pure. */
export function directRuns(command, cwd, project) {
  const runs = []
  let dir = cwd
  for (const segment of splitSegments(command)) {
    const t = dropPrefixes(tokenize(segment))
    if (t[0] === "cd" && t[1]) {
      dir = resolve(dir, t[1])
      continue
    }
    if (t[0] === "npx") {
      t.shift()
      while (t[0]?.startsWith("-")) t.shift()
    }
    if (!t.length) continue
    let script = t[0]
    if (INTERPRETER.test(t[0])) {
      const at = t.findIndex((x, i) => i > 0 && SCRIPT_EXT.test(x))
      script = at === -1 || t.slice(1, at).some((x) => INLINE.has(x)) ? null : t[at]
    }
    if (!script || !SCRIPT_EXT.test(script) || TEST_FILE.test(script)) continue
    const rel = relative(project, resolve(dir, script)).split(sep).join("/")
    if (rel.startsWith("scripts/") || rel.startsWith(`${STATE_DIR}/scratch/`)) runs.push(rel)
  }
  return runs
}

function recordRuns(project, scripts) {
  if (!scripts.length) return
  try {
    mkdirSync(join(project, STATE_DIR), { recursive: true })
    const at = new Date().toISOString()
    appendFileSync(join(project, STATE_DIR, USAGE_FILE), scripts.map((script) => `${JSON.stringify({ at, script })}\n`).join(""))
  } catch {
    /* usage data is optional */
  }
}

/** Scripts a Bash command created; older Claude Code lists only "changed", so tracked files are dropped. */
function createdByBash(response, project) {
  const created = bashFiles(response, "createdFiles")
  return (created.length ? created : bashFiles(response)).filter((f) => strayReason(f, project) && !tryGit(project, ["ls-files", "--", f]))
}

function main() {
  let input = {}
  try {
    input = JSON.parse(readFileSync(0, "utf8"))
  } catch {
    return
  }
  const { tool_name: tool = "Write", tool_input: args = {}, tool_response: response } = input
  const cwd = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()
  const project = findProjectDir(cwd)
  const bash = tool === "Bash"
  hookLog(`PostToolUse:${tool}`, `${bash ? "" : args.file_path} project=${project}`)
  if (!project) return
  if (bash) recordRuns(project, directRuns(String(args.command ?? ""), cwd, project))

  const file = args.file_path
  const written = bash ? bashFiles(response) : file ? [file] : []
  const maybeStray = bash ? createdByBash(response, project) : tool === "Write" ? written : []
  const notes = []
  const library = globalLibrary()?.dir
  for (const f of maybeStray) {
    const reason = strayReason(f, project, library)
    if (reason)
      notes.push(
        `[agent-kit] You wrote a script ${reason} (${f}); it won't be found again. Follow the \`scripts\` skill: search first (\`scripts.mjs find\`), keep throwaway scripts in ${STATE_DIR}/scratch/ with an @summary line, kept ones in scripts/<area>/ with @summary/@usage and a test.`,
      )
  }
  for (const f of written) {
    const problems = writtenEntryProblems(f, project)
    if (problems.length) notes.push(`[agent-kit] Knowledge entry ${relative(project, f)} needs a fix: ${problems.join("; ")}.`)
  }
  try {
    const diff = response?.bashEditDiff
    notes.push(...recordEdits(project, { session: input.session_id, files: written, hunks: hunksIn(response, bash), ...(bash ? { ms: Number(input.duration_ms) || 0, unsure: diff?.shared === true } : {}) }))
  } catch (e) {
    hookLog(`PostToolUse:${tool}`, `files: ${e.message}`)
  }
  if (!notes.length) return
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: notes.slice(0, 5).join("\n") } }))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main()
