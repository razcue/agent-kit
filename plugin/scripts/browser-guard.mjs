#!/usr/bin/env node
// PreToolUse hook for browser tools (navigate, browser_batch, javascript_tool): blocks
// opening a production host listed in agent-kit.json `qa.forbiddenHosts`, or one of its
// subdomains. Silent outside agent-kit projects; never fails (bad input → allowed).
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { findProjectDir, hookLog, readProject } from "./config.mjs"

/** Lower-case host of a URL or bare host (`erp.example.com/x`); null for "back"/"forward" or junk. */
export function hostOf(value) {
  const text = String(value ?? "").trim()
  if (!text || !/[.:]|localhost/i.test(text)) return null
  try {
    return new URL(/^[a-z][\w+.-]*:\/\//i.test(text) ? text : `https://${text}`).hostname.toLowerCase() || null
  } catch {
    return null
  }
}

/** URLs and script text a browser tool call would act on (a batch: every item). */
export function targetsOf(input) {
  if (!input || typeof input !== "object") return []
  const out = []
  if (typeof input.url === "string") out.push(input.url)
  if (typeof input.text === "string" && input.action === "javascript_exec") out.push(input.text)
  if (Array.isArray(input.actions)) for (const a of input.actions) out.push(...targetsOf(a?.input))
  return out
}

/**
 * The forbidden host a target hits, else null: the target's host is it or a subdomain,
 * or the text names it anywhere (script code, a redirect parameter). `myerp.example.com`
 * does not hit `erp.example.com`.
 */
export function blockedHost(targets, forbidden) {
  const hosts = forbidden.map((h) => hostOf(h)).filter(Boolean)
  for (const t of targets) {
    const host = hostOf(t)
    for (const f of hosts) {
      if (host === f || host?.endsWith(`.${f}`)) return f
      if (new RegExp(`(^|[^\\w.-])([\\w-]+\\.)*${f.replaceAll(".", "\\.")}(?![\\w.-]*\\w)`, "i").test(t)) return f
    }
  }
  return null
}

function main() {
  let input
  try {
    input = JSON.parse(readFileSync(0, "utf8"))
  } catch {
    return 0
  }
  const cwd = input?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()
  const project = readProject(findProjectDir(cwd))
  const forbidden = project?.qa?.forbiddenHosts
  if (!Array.isArray(forbidden) || !forbidden.length) return 0
  const host = blockedHost(targetsOf(input.tool_input), forbidden)
  hookLog(`PreToolUse:${input.tool_name ?? "browser"}`, host ?? "allowed")
  if (!host) return 0
  process.stderr.write(
    `[agent-kit browser-guard] ${host} is a production host for this project (agent-kit.json qa.forbiddenHosts): Claude never opens it in a browser. Use the dev URL (qa.devUrl), or ask the user to check production themselves.\n`,
  )
  return 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    process.exit(main())
  } catch {
    process.exit(0)
  }
}
