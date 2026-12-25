import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { addCommand, dirtyFiles, fileOwners, itemOfPath, readRecord, startRecord } from "../plugin/scripts/files.mjs"
import { itemKey } from "../plugin/scripts/work.mjs"
import { FEATURE, SCRIPTS, git, project, put } from "./helpers/work-fixture.mjs"

const PROPOSAL = (n) => `---\nid: ${n}\nstatus: in-progress\n---\n# ${n}\n`
const commit = (dir, date) => {
  git(dir, "add", "-A")
  execFileSync("git", ["-C", dir, "-c", "user.email=t@t", "-c", "user.name=t", "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "c"], { env: { ...process.env, ...(date ? { GIT_COMMITTER_DATE: date } : {}) } })
}
const LONG_AGO = "2026-01-01T00:00:00Z"
const setup = (files = {}, record = true) => {
  const dir = project({ ".gitignore": ".agent-kit/\n", "work/changes/067-old/proposal.md": PROPOSAL("067-old"), "work/changes/073-stock/proposal.md": PROPOSAL("073-stock"), "work/changes/074-cash/proposal.md": PROPOSAL("074-cash"), ...files })
  commit(dir, LONG_AGO)
  if (record) startRecord(dir) // as SessionStart does
  return dir
}
const hook = (dir, session, rel, extra = {}) => {
  const r = spawnSync("node", [join(SCRIPTS, "script-nudge.mjs")], { input: JSON.stringify({ cwd: dir, session_id: session, tool_name: "Edit", tool_input: { file_path: join(dir, rel) }, ...extra }), encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : ""
}
const edit = (dir, session, rel, text = `${session} ${Math.random()}\n`) => (put(dir, rel, text), hook(dir, session, rel))
const bash = (dir, session, rels, ms, diff = {}) => hook(dir, session, "", { tool_name: "Bash", tool_input: { command: "x" }, duration_ms: ms, tool_response: { bashEditDiff: { changedFiles: rels.map((r) => join(dir, r)), ...diff } } })
const work = (dir, args, env = {}) => {
  const r = spawnSync("node", [join(SCRIPTS, "work.mjs"), ...args], { cwd: dir, env: { ...process.env, CLAUDE_CODE_SESSION_ID: "", CLAUDE_PROJECT_DIR: dir, ...env }, encoding: "utf8" })
  return { code: r.status, out: r.stdout + r.stderr }
}
/** { only, shared, unassigned } as printed by \`work files\`. */
const lists = (dir, id) => {
  const { out } = work(dir, ["files", id, "--all"])
  const part = (title) => (out.split(/^# /m).find((s) => s.startsWith(title)) ?? "").split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2))
  return { only: part("Only"), shared: part("Shared"), unassigned: part("Unassigned"), out }
}

test("files.R1.S1 two sessions on two changes: each file under its own", () => {
  const dir = setup()
  edit(dir, "A", "work/changes/073-stock/tasks.md")
  edit(dir, "B", "work/changes/074-cash/tasks.md")
  edit(dir, "A", "a.ts")
  edit(dir, "B", "b.ts")
  assert.deepEqual(lists(dir, "073").only, ["a.ts (new)", "work/changes/073-stock/tasks.md (new)"])
  assert.deepEqual(lists(dir, "074").only, ["b.ts (new)", "work/changes/074-cash/tasks.md (new)"])
})

test("files.R1.S2 files.R1.S4 edits before the first work file go to it; a later change takes the next ones", () => {
  const dir = setup()
  edit(dir, "A", "one.ts")
  edit(dir, "A", "two.ts")
  assert.match(lists(dir, "073").unassigned.join("\n"), /one\.ts.*a session without a change/)
  edit(dir, "A", "work/changes/073-stock/tasks.md")
  edit(dir, "A", "work/changes/074-cash/tasks.md")
  edit(dir, "A", "three.ts")
  assert.deepEqual(lists(dir, "073").only, ["one.ts (new)", "two.ts (new)", "work/changes/073-stock/tasks.md (new)"])
  assert.deepEqual(lists(dir, "074").only, ["three.ts (new)", "work/changes/074-cash/tasks.md (new)"])
})

test("files.R1.S3 a session without a change; `work use` names it", () => {
  const dir = setup()
  edit(dir, "A", "a.ts")
  assert.match(lists(dir, "073").unassigned[0], /^a\.ts \(new\) — a session without a change, \d{4}-\d\d-\d\d$/)
  assert.equal(work(dir, ["use", "073"]).code, 1, "outside a session")
  assert.equal(work(dir, ["use", "073"], { CLAUDE_CODE_SESSION_ID: "A" }).code, 0)
  assert.deepEqual(lists(dir, "073").only, ["a.ts (new)"])
})

test("files.R1.S5 a list shared with another command is only a maybe", () => {
  const dir = setup()
  edit(dir, "A", "work/changes/073-stock/tasks.md")
  put(dir, "a.ts", "x")
  bash(dir, "A", ["a.ts"], 5, { shared: true })
  const r = lists(dir, "073")
  assert.deepEqual(r.unassigned, ["a.ts (new) — maybe 073-stock"])
  assert.doesNotMatch(r.out.split("# Unassigned")[0], /a\.ts/)
})

test("files.R1.S6 another session's edit during a command belongs to that session only", () => {
  const on = [{ at: 1, session: "A", item: "changes/073-a" }, { at: 1, session: "B", item: "changes/074-b" }]
  const owners = (...edits) => {
    const o = fileOwners([...on, ...edits.map((e) => ({ file: "x.ts", ...e }))]).get("x.ts")
    return [[...o.owners].sort(), [...o.maybe].sort()]
  }
  assert.deepEqual(owners({ at: 50_000, session: "B" }, { at: 60_000, session: "A", ms: 30_000 }), [["changes/074-b"], []])
  assert.deepEqual(owners({ at: 20_000, session: "B" }, { at: 60_000, session: "A", ms: 30_000 }), [["changes/073-a", "changes/074-b"], []], "before it started: both edited it")
  assert.deepEqual(owners({ at: 50_000, session: "B", ms: 9_000 }, { at: 60_000, session: "A", ms: 30_000 }), [[], ["changes/073-a", "changes/074-b"]], "two commands at once: nobody knows")
})

test("files.R2.S1 only, shared and unassigned; the command has the first list", () => {
  const dir = setup()
  edit(dir, "O", "work/changes/067-old/tasks.md")
  edit(dir, "O", "both.ts")
  edit(dir, "A", "work/changes/073-stock/tasks.md")
  edit(dir, "A", "mine.ts")
  edit(dir, "A", "both.ts")
  put(dir, "by-hand.ts", "x")
  const r = lists(dir, "073")
  assert.deepEqual(r.shared, ["both.ts (new) — also 067-old (a new file can't be split)"])
  assert.deepEqual(r.unassigned, ["by-hand.ts (new) — no recorded edit"])
  assert.match(r.out, /git --literal-pathspecs add -- \\\n {2}mine\.ts \\\n {2}work\/changes\/073-stock\/tasks\.md\n/)
})

test("files.R2.S2 committed edits no longer count", () => {
  const times = new Map([["x.ts", 5_999]])
  const events = [{ at: 1, session: "O", item: "changes/067-o" }, { at: 1, session: "A", item: "changes/073-a" }, { at: 4_000, session: "O", file: "x.ts" }, { at: 7_000, session: "A", file: "x.ts" }]
  assert.deepEqual([...fileOwners(events, times).get("x.ts").owners], ["changes/073-a"])
  const dir = setup()
  edit(dir, "O", "work/changes/067-old/tasks.md")
  edit(dir, "O", "x ñ.ts")
  commit(dir)
  put(dir, "x ñ.ts", "by hand")
  assert.deepEqual(lists(dir, "067").only, [])
  assert.deepEqual(lists(dir, "067").unassigned, ["x ñ.ts — no recorded edit"])
})

test("files.R2.S3 new, deleted and oddly named files, quoted for a shell and literal for git", () => {
  const names = ["server/api/[id].ts", "it's $HOME.ts", "i.ts", "gone.ts"]
  const dir = setup({ "gone.ts": "x", "i.ts": "x" })
  edit(dir, "A", "work/changes/073-stock/tasks.md")
  for (const n of names.slice(0, 2)) edit(dir, "A", n)
  put(dir, "server/api/i.ts", "not in the list: [id] must not match it")
  rmSync(join(dir, "gone.ts"))
  bash(dir, "A", ["gone.ts"], 5)
  const { only, out } = lists(dir, "073")
  assert.deepEqual(only.sort(), ["gone.ts (deleted)", "it's $HOME.ts (new)", "server/api/[id].ts (new)", "work/changes/073-stock/tasks.md (new)"])
  // What the shell passes on, and which files git finds for those literal paths.
  const args = execFileSync("sh", ["-c", out.slice(out.indexOf("git --literal"), out.indexOf("\n\n# ")).replace("git --literal-pathspecs add --", "printf '%s\\n'")], { encoding: "utf8" }).trim().split("\n")
  assert.deepEqual(args.sort(), only.map((f) => f.replace(/ \((new|deleted)\)$/, "")).sort())
  assert.deepEqual(git(dir, "--literal-pathspecs", "ls-files", "-z", "--others", "--deleted", "--", ...args).split("\0").filter(Boolean).sort(), args.sort())
  assert.match(addCommand(["-x.ts"]), / -- \\\n {2}-x\.ts/)
})

test("files.R2.S4 files.R2.S5 nothing to commit; an unknown or ambiguous change", () => {
  const dir = setup({ "work/features/073-quick.md": FEATURE("done") })
  const r = work(dir, ["files", "changes/073"])
  assert.equal(r.code, 0)
  assert.match(r.out, /No uncommitted file belongs only to 073-stock/)
  assert.doesNotMatch(r.out, /git /)
  assert.equal(work(dir, ["files", "999"]).code, 1)
  assert.match(work(dir, ["files", "999"]).out, /no feature or change "999"/)
  assert.equal(itemKey(dir, "073"), "changes/073-stock", "the active one")
  put(dir, "work/features/073-quick.md", FEATURE("in-progress"))
  assert.match(work(dir, ["files", "073"]).out, /matches features\/073-quick, changes\/073-stock/)
})

test("files.R2.S6 files uncommitted before the record began stay unassigned, then carry a warning", () => {
  const dir = setup({ "app.ts": "1\n" }, false)
  put(dir, "app.ts", "2\n")
  spawnSync("node", [join(SCRIPTS, "session-start.mjs")], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, input: "{}" })
  assert.deepEqual(readRecord(dir)[0].before, ["app.ts"])
  assert.deepEqual(lists(dir, "073").unassigned, ["app.ts — uncommitted before files were recorded"])
  edit(dir, "A", "work/changes/073-stock/tasks.md")
  edit(dir, "A", "app.ts")
  assert.match(lists(dir, "073").only[0], /^app\.ts ⚠ also holds edits from before/)
})

test("files.R3.S1 a shared file is announced once, naming the other change", () => {
  const dir = setup()
  edit(dir, "O", "work/changes/067-old/tasks.md")
  assert.equal(edit(dir, "O", "both.ts"), "")
  edit(dir, "A", "work/changes/073-stock/tasks.md")
  assert.match(edit(dir, "A", "both.ts"), /both\.ts \(067-old\)/)
  assert.equal(edit(dir, "A", "both.ts"), "")
  assert.equal(edit(dir, "A2", "work/changes/067-old/plan.md"), "")
})

test("files.R3.S2 generated files and other items' work files are never announced", () => {
  const dir = setup()
  for (const f of ["work/BOARD.md", ".knowledge/index.md", ".knowledge/ux/log.md", "scripts/README.md", "work/changes/067-old/tasks.md"]) {
    edit(dir, "O", "work/changes/067-old/plan.md")
    edit(dir, "O", f)
    edit(dir, "A", "work/changes/073-stock/tasks.md")
    assert.equal(edit(dir, "A", f), "", f)
  }
})

test("files.R4.S1 the tree, the index and the refs stay as they were", () => {
  const dir = setup({ "a.ts": "1\n", "b.ts": "1\n" })
  put(dir, "a.ts", "staged\n")
  git(dir, "add", "a.ts")
  put(dir, "a.ts", "and more\n")
  put(dir, "b.ts", "2\n")
  const state = () => [readFileSync(join(dir, ".git/index")).toString("hex"), git(dir, "for-each-ref"), git(dir, "rev-parse", "HEAD"), ...["a.ts", "b.ts"].map((f) => readFileSync(join(dir, f), "utf8"))]
  const before = state()
  hook(dir, "A", "a.ts")
  hook(dir, "A", "work/changes/073-stock/proposal.md")
  work(dir, ["use", "073"], { CLAUDE_CODE_SESSION_ID: "A" })
  assert.match(lists(dir, "073").only.join(), /^a\.ts/)
  assert.deepEqual(state(), before)
  assert.deepEqual([...dirtyFiles(dir).keys()], ["a.ts", "b.ts"])
})

test("files: outside git, without a session id, or in a project inside a repository", () => {
  const dir = setup({}, false)
  mkdirSync(join(dir, "apps/web/work/changes/001-x"), { recursive: true })
  const inner = join(dir, "apps/web")
  put(inner, "agent-kit.json", "{}")
  put(inner, "work/changes/001-x/proposal.md", PROPOSAL("001-x"))
  startRecord(inner)
  hook(inner, "A", "work/changes/001-x/proposal.md")
  edit(inner, "A", "page.vue")
  assert.deepEqual(lists(inner, "001").only, ["page.vue (new)", "work/changes/001-x/proposal.md (new) ⚠ also holds edits from before files were recorded"])
  commit(dir)
  assert.deepEqual(lists(inner, "001").only, [])
  hook(dir, undefined, "a.ts")
  assert.equal(existsSync(join(dir, ".agent-kit/files.jsonl")), false)
  assert.equal(itemOfPath("work/features/012-a.md"), "features/012-a")
  assert.equal(itemOfPath("work/changes/README.md"), null)
})
