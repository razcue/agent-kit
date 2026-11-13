import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { blockedHost, hostOf, targetsOf } from "../plugin/scripts/browser-guard.mjs"

const GUARD = fileURLToPath(new URL("../plugin/scripts/browser-guard.mjs", import.meta.url))
const LIST = ["erp.example.com"]
const hook = (cwd, payload) => spawnSync("node", [GUARD], { cwd, input: typeof payload === "string" ? payload : JSON.stringify({ cwd, ...payload }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: cwd } })
const project = (forbiddenHosts) => {
  const dir = mkdtempSync(join(tmpdir(), "ak-browser-"))
  writeFileSync(join(dir, "agent-kit.json"), JSON.stringify({ version: 1, name: "x", qa: forbiddenHosts ? { forbiddenHosts } : undefined }))
  return dir
}

describe("browser guard", () => {
  it("hosts from URLs, with or without protocol", () => {
    assert.equal(hostOf("https://ERP.example.com/#despacho"), "erp.example.com")
    assert.equal(hostOf("app.erp.example.com"), "app.erp.example.com")
    assert.equal(hostOf("http://localhost:3000/x"), "localhost")
    assert.equal(hostOf("back"), null)
    assert.equal(hostOf(""), null)
  })

  it("qa.R14.S1 navigation to a forbidden host is blocked, naming the host", () => {
    const dir = project(LIST)
    const r = hook(dir, { tool_name: "mcp__claude-in-chrome__navigate", tool_input: { url: "https://erp.example.com/#despacho" } })
    assert.equal(r.status, 2)
    assert.match(r.stderr, /erp\.example\.com/)
  })

  it("qa.R14.S2 subdomains are blocked, look-alike hosts are not", () => {
    assert.equal(blockedHost(["app.erp.example.com"], LIST), "erp.example.com")
    assert.equal(blockedHost(["https://myerp.example.com"], LIST), null)
  })

  it("qa.R14.S3 a navigate inside a batch blocks the whole batch", () => {
    const input = { actions: [{ name: "computer", input: { action: "left_click", coordinate: [1, 2] } }, { name: "navigate", input: { url: "https://erp.example.com", tabId: 1 } }] }
    assert.deepEqual(targetsOf(input), ["https://erp.example.com"])
    const r = hook(project(LIST), { tool_name: "mcp__claude-in-chrome__browser_batch", tool_input: input })
    assert.equal(r.status, 2)
  })

  it("qa.R14.S4 a script naming the host is blocked", () => {
    const r = hook(project(LIST), { tool_name: "mcp__claude-in-chrome__javascript_tool", tool_input: { action: "javascript_exec", tabId: 1, text: "location.href = 'https://erp.example.com/#x'" } })
    assert.equal(r.status, 2)
  })

  it("qa.R14.S5 local dev is allowed", () => {
    const r = hook(project(LIST), { tool_name: "mcp__claude-in-chrome__navigate", tool_input: { url: "http://localhost:3000" } })
    assert.equal(r.status, 0)
    assert.equal(r.stderr, "")
  })

  it("qa.R14.S6 no list or no project: allowed and silent", () => {
    for (const dir of [project(null), mkdtempSync(join(tmpdir(), "not-agent-kit-"))]) {
      const r = hook(dir, { tool_name: "mcp__claude-in-chrome__navigate", tool_input: { url: "https://erp.example.com" } })
      assert.equal(r.status, 0)
      assert.equal(r.stdout + r.stderr, "")
    }
  })

  it("qa.R14.S7 bad input exits 0 without output", () => {
    const dir = project(LIST)
    for (const payload of ["not json", { tool_name: "mcp__claude-in-chrome__navigate", tool_input: {} }, { tool_name: "x" }]) {
      const r = hook(dir, payload)
      assert.equal(r.status, 0)
      assert.equal(r.stdout + r.stderr, "")
    }
  })
})
