import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { test } from "node:test"
import { checkRules, globToRegExp, ruleProblem } from "../plugin/scripts/rules.mjs"
import { SCRIPTS, git, project, put } from "./helpers/work-fixture.mjs"

const RULE = { files: "app/**/*.vue", pattern: "<Badge\\b", message: "no chips in tables", bad: "<Badge>x</Badge>", good: "<span>x</span>" }
const run = (dir, script = "preflight.mjs") => {
  const r = spawnSync("node", [join(SCRIPTS, script)], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8" })
  return { code: r.status, out: r.stdout + r.stderr }
}
/** A committed page with a chip; the change adds a second one. */
const setup = (rules = {}) => {
  const dir = project({ "app/pages/list.vue": "<Badge>old</Badge>\n" }, "main")
  git(dir, "add", "-A")
  git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "c")
  put(dir, "app/pages/list.vue", "<Badge>old</Badge>\n<Badge>new</Badge>\n")
  for (const [n, r] of Object.entries(rules)) put(dir, `work/rules/${n}.json`, typeof r === "string" ? r : JSON.stringify(r))
  return dir
}

test("preflight.R4.S1 a match on an added line warns; the old line doesn't", () => {
  const { code, out } = run(setup({ "no-chips": RULE }))
  assert.equal(code, 0, out)
  assert.match(out, /- `app\/pages\/list\.vue:2` no chips in tables \(rule `no-chips`\)/)
  assert.doesNotMatch(out, /list\.vue:1`/)
})

test("preflight.R4.S2 the examples prove the rule, or it is off", () => {
  assert.equal(ruleProblem(RULE), null)
  assert.match(ruleProblem({ ...RULE, bad: "<span>" }), /`bad` example doesn't match/)
  assert.match(ruleProblem({ ...RULE, bad: ["<Badge>", "<span>"] }), /`bad`/, "every bad example")
  assert.match(ruleProblem({ ...RULE, good: "<Badge>" }), /`good` example matches/)
  for (const f of ["bad", "good", "files", "message"]) assert.match(ruleProblem({ ...RULE, [f]: undefined }), new RegExp(`missing \`${f}\``))
  const dir = setup({ "no-chips": { ...RULE, good: "" }, other: "{ not json" })
  const { out } = run(dir)
  assert.match(out, /rule `no-chips` is off: missing `good`/)
  assert.match(out, /rule `other` is off: not valid JSON/)
  assert.doesNotMatch(out, /no chips in tables/)
  assert.equal(run(dir, "rules.mjs").code, 1)
})

test("preflight.R4.S3 a blocking rule", () => {
  const { code, out } = run(setup({ "no-chips": { ...RULE, level: "block" } }))
  assert.equal(code, 1)
  assert.match(out, /Violations \(must fix\)\n\n- `app\/pages\/list\.vue:2` no chips/)
  assert.match(ruleProblem({ ...RULE, level: "error" }), /warn or block/)
})

test("preflight.R4.S4 an invalid or endless pattern turns that rule off, not the others", () => {
  assert.match(ruleProblem({ ...RULE, pattern: "(" }), /invalid pattern/)
  const slow = { files: "**", pattern: "^(a+)+$", message: "slow", bad: "aa", good: "b" }
  const added = new Map([["app/x.vue", [{ line: 1, text: `${"a".repeat(40)}!` }, { line: 2, text: "<Badge>" }]]])
  const r = checkRules([{ name: "slow", rule: slow, problem: null }, { name: "chips", rule: RULE, problem: null }], added)
  assert.match(r.warnings[0], /rule `slow` is off: the pattern is too slow/)
  assert.match(r.warnings[1], /`app\/x\.vue:2` no chips/)
})

test("preflight.R4.S5 no rules: the same output as before", () => {
  const { code, out } = run(setup())
  assert.equal(code, 0)
  assert.doesNotMatch(out, /rule/)
  assert.deepEqual(checkRules([], new Map()), { warnings: [], violations: [] })
})

test("rules: globs", () => {
  const ok = (g, f) => globToRegExp(g).test(f)
  assert.ok(ok("app/**/*.vue", "app/a.vue") && ok("app/**/*.vue", "app/x/y/a.vue") && !ok("app/**/*.vue", "web/app/a.vue"))
  assert.ok(ok("**/*.{ts,vue}", "a.ts") && ok("**/*.{ts,vue}", "b/a.vue") && !ok("**/*.{ts,vue}", "a.tsx"))
  assert.ok(ok("api/[id].ts", "api/[id].ts") && !ok("api/[id].ts", "api/i.ts") && !ok("*.ts", "a/b.ts"))
})
