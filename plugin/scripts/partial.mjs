#!/usr/bin/env node
// Checks one change apart from the rest of the tree: the last commit plus its files, in a temporary
// folder, with the project's own checks. Never touches the working tree, the index or a ref.
// Used through `work.mjs check`; preflight uses `emptyTypecheck`.
import { spawnSync } from "node:child_process"
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, dirname, join, relative, resolve, sep } from "node:path"
import { git, repoRoot, tryGit } from "./changes.mjs"
import { readJson, readProject } from "./config.mjs"
import { filesOf, itemName, why } from "./files.mjs"

const TIMEOUT_MS = 10 * 60 * 1000
const PASSED = 0
const FAILED = 1
const NOT_CHECKED = 3

// ── what to run ──────────────────────────────────────────────────────────
/** JSON with comments and trailing commas, as tsconfig.json allows. */
function readJsonc(file) {
  try {
    const text = readFileSync(file, "utf8").replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s) => s ?? "")
    return JSON.parse(text.replace(/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g, (_, s) => s ?? ""))
  } catch {
    return null
  }
}

/** Why a typecheck command looks at no files, or null. `dir` holds the tsconfig.json. */
export function emptyTypecheck(dir, command) {
  if (!/(^|[\s;&|/])(vue-)?tsc(\s|$)/.test(command ?? "") || /\s(-b|--build|-p|--project)(\s|=|$)/.test(command)) return null
  const ts = readJsonc(join(dir, "tsconfig.json"))
  if (!Array.isArray(ts?.files) || ts.files.length || ts.include || !ts.references?.length) return null
  return `\`${command}\` looks at no files: tsconfig.json has only references. Use \`-b\` (\`${command.replace(/\b((?:vue-)?tsc)\b/, "$1 -b")}\`), or \`-p\` for each of them`
}

/** The commands to run: `check` in agent-kit.json, else the `typecheck` script. */
export function checkCommands(project) {
  const own = readProject(project)?.check
  const list = (Array.isArray(own) ? own : own ? [own] : []).filter((c) => typeof c === "string" && c.trim())
  if (list.length) return list.map((command) => ({ command, empty: emptyTypecheck(project, command) }))
  const script = readJson(join(project, "package.json"))?.scripts?.typecheck
  return script ? [{ command: "npm run typecheck", empty: emptyTypecheck(project, script) }] : []
}

// ── the temporary folder ─────────────────────────────────────────────────
function put(path, data) {
  rmSync(path, { force: true })
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, data)
}

/** The last commit, whole: `git archive` leaves out files marked export-ignore, so they are added. */
function unpack(root, dir) {
  const tar = join(dir, ".ak-head.tar")
  git(root, ["archive", "--format=tar", "-o", tar, "HEAD"])
  const r = spawnSync("tar", ["-xf", tar], { cwd: dir, encoding: "utf8" })
  if (r.status !== 0) throw new Error(`tar failed: ${r.stderr || r.error?.message}`)
  rmSync(tar)
  for (const row of git(root, ["ls-tree", "-r", "-z", "HEAD"]).split("\0").filter(Boolean)) {
    const [, type, sha, file] = row.match(/^\d+ (\w+) (\w+)\t([\s\S]+)$/)
    if (type !== "blob" || lstatSync(join(dir, file), { throwIfNoEntry: false })) continue
    put(join(dir, file), spawnSync("git", ["-C", root, "cat-file", "blob", sha], { maxBuffer: 256 * 1024 * 1024 }).stdout)
  }
}

/**
 * node_modules made of links to the installed packages. The folder itself is new, so caches stay out of
 * the project, and a workspace package points into the temporary folder, not into the working tree.
 */
export function linkModules(from, to, root, dir) {
  mkdirSync(to, { recursive: true })
  for (const e of readdirSync(from, { withFileTypes: true })) {
    if (e.name.startsWith(".") && e.name !== ".bin" && e.name !== ".pnpm") continue
    const source = join(from, e.name)
    if (e.name.startsWith("@") && e.isDirectory()) {
      linkModules(source, join(to, e.name), root, dir)
      continue
    }
    let target = source
    if (e.isSymbolicLink()) {
      const real = resolve(from, readlinkSync(source))
      const rel = relative(root, real)
      if (!rel.startsWith("..") && !rel.split(sep).includes("node_modules")) target = join(dir, rel)
    }
    symlinkSync(target, join(to, e.name), "junction")
  }
}

/** Folders of the last commit with a package.json, relative to the repository. */
const packages = (root) => git(root, ["ls-tree", "-r", "-z", "--name-only", "HEAD"]).split("\0").filter((f) => /(^|\/)package\.json$/.test(f)).map((f) => dirname(f))

/** The project folder of a partial tree: the last commit plus the item's own files and lines. */
function build(project, dir, { only, shared }) {
  const root = realpathSync(repoRoot(project))
  const prefix = tryGit(project, ["rev-parse", "--show-prefix"]) ?? ""
  unpack(root, dir)
  const target = join(dir, prefix)
  for (const r of only) {
    const to = join(target, r.file)
    rmSync(to, { force: true, recursive: true })
    if (!lstatSync(join(project, r.file), { throwIfNoEntry: false })) continue
    mkdirSync(dirname(to), { recursive: true })
    cpSync(join(project, r.file), to, { verbatimSymlinks: true })
  }
  for (const r of shared) if (r.split) put(join(target, r.file), Buffer.from(r.split.own, "latin1"))
  for (const p of packages(root)) {
    const modules = join(root, p, "node_modules")
    if (existsSync(modules) && existsSync(join(dir, p))) linkModules(modules, join(dir, p, "node_modules"), root, dir)
  }
  return target
}

// ── run ──────────────────────────────────────────────────────────────────
function runIn(dir, command, bins) {
  const env = { ...process.env, PATH: [...bins, process.env.PATH].join(delimiter) }
  for (const k of Object.keys(env)) if (/^(GIT_|npm_|INIT_CWD$|CLAUDE_PROJECT_DIR$)/.test(k)) delete env[k]
  const r = spawnSync(command, { cwd: dir, env, shell: true, encoding: "utf8", timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] })
  const text = `${r.stdout ?? ""}${r.stderr ?? ""}`.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
  let stopped = null
  if (r.error?.code === "ETIMEDOUT") stopped = "took over 10 minutes"
  else if (/JavaScript heap out of memory/.test(text) || r.status === 137) stopped = "ran out of memory: split it into smaller commands in `check` (agent-kit.json)"
  else if (r.status === 127) stopped = "command not found"
  else if (r.error || r.status === null || r.status > 128) stopped = `was stopped (${r.error?.code ?? r.signal ?? `exit ${r.status}`})`
  return { ok: r.status === 0 && !stopped, stopped, text }
}

/** Uncommitted files left out that the errors seem to need: [{ file, others }]. Pure but for `read`. */
export function missing(text, left, read) {
  const stem = (f) => f.replace(/(\.d)?\.\w+$/, "").replace(/\/index$/, "")
  const paths = [...text.matchAll(/['"]([^'"\s]*\/[^'"\s]*|\.[^'"\s]*)['"]/g)].map((m) => stem(m[1].replace(/^([.@~#]*\/)+/, ""))).filter(Boolean)
  const names = [...new Set([...text.matchAll(/Cannot find name '(\w+)'/g)].map((m) => m[1]))]
  return left.filter(({ file }) => {
    const s = `/${stem(file)}`
    if (paths.some((p) => s.endsWith(`/${p}`) || `/${p}`.endsWith(s))) return true
    if (!names.length || !/\.(ts|js|mjs|vue)$/.test(file)) return false
    const code = read(file)
    return names.some((n) => new RegExp(`\\bexport\\b[^\\n]*\\b${n}\\b`).test(code))
  })
}

/** `work check <id>`: prints the result; returns the exit code (0 passed, 1 failed, 3 not checked). */
export function checkItem(project, item, { keep = false, log = console.log } = {}) {
  const name = itemName(item)
  const commands = checkCommands(project)
  if (!commands.length) {
    log('Nothing to run. Set `"check": ["<command>", …]` in agent-kit.json, or a `typecheck` script in package.json.')
    return FAILED
  }
  const files = filesOf(project, item)
  const split = files.shared.filter((r) => r.split)
  if (!files.only.length && !split.length) {
    log(`Not checked: no uncommitted file or line belongs only to ${name}.`)
    return NOT_CHECKED
  }
  const taken = new Set([...files.only, ...split].map((r) => r.file))
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "ak-partial-")))
  // Ctrl+C stops the running command; the folder is still removed.
  const onStop = () => {}
  process.on("SIGINT", onStop)
  let code = PASSED
  try {
    const target = build(project, dir, files)
    log(`# ${name} alone: the last commit + ${files.only.length} file(s)${split.length ? ` + its lines of ${split.length} shared file(s)` : ""}`)
    for (const r of files.only) log(`- ${r.file}`)
    for (const r of split) log(`- ${r.file} (${r.split.count} of ${r.split.total} blocks)`)
    const left = files.shared.filter((r) => !r.split)
    if (left.length) log(`\nLeft out, shared: ${left.map((r) => r.file).join(", ")}`)
    log("")
    const bins = [...new Set([join(target, "node_modules", ".bin"), join(dir, "node_modules", ".bin")])]
    for (const p of packages(repoRoot(project))) {
      const post = readJson(join(dir, p, "package.json"))?.scripts?.postinstall
      if (!/\b(nuxt|nuxi) prepare\b/.test(post ?? "")) continue
      const r = runIn(join(dir, p), "nuxt prepare", [join(dir, p, "node_modules", ".bin"), ...bins])
      if (r.ok) continue
      log(`? nuxt prepare — ${r.stopped ?? "failed"}\n${r.text.trim().split("\n").slice(-20).join("\n")}`)
      code = NOT_CHECKED
    }
    for (const { command, empty } of commands) {
      if (empty) {
        log(`? ${command} — not checked: ${empty}`)
        if (code !== FAILED) code = NOT_CHECKED
        continue
      }
      const start = Date.now()
      const r = runIn(target, command, bins)
      const time = `${Math.round((Date.now() - start) / 1000)} s`
      if (r.ok) {
        log(`✓ ${command} (${time})`)
        continue
      }
      if (r.stopped) {
        log(`? ${command} — not checked: ${r.stopped} (${time})`)
        if (code !== FAILED) code = NOT_CHECKED
        continue
      }
      code = FAILED
      const lines = r.text.split("\n").filter((l) => l.trim())
      const errors = lines.filter((l) => /\berror\b/i.test(l))
      const shown = (errors.length ? errors : lines).slice(0, 20)
      log(`✗ ${command} (${time})\n${shown.map((l) => `  ${l.replaceAll(`${dir}/`, "")}`).join("\n")}`)
      if (errors.length > shown.length) log(`  … ${errors.length - shown.length} more`)
      const left = files.rest.filter((x) => !taken.has(x.file))
      const need = missing(r.text, left, (f) => {
        try {
          return readFileSync(join(project, f), "utf8")
        } catch {
          return ""
        }
      })
      if (need.length) log(`\nLeft out, and probably needed:\n${need.slice(0, 10).map((x) => `- ${x.file} — ${why(x)}`).join("\n")}`)
    }
  } finally {
    process.off("SIGINT", onStop)
    if (keep) log(`\nkept: ${dir}`)
    else rmSync(dir, { recursive: true, force: true })
  }
  log(`\n${{ [PASSED]: `PASSED — ${name} stands alone`, [FAILED]: `FAILED — ${name} doesn't pass alone`, [NOT_CHECKED]: "NOT CHECKED — at least one check gave no result" }[code]}`)
  return code
}
