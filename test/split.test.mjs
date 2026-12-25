import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { readRecord, startRecord } from "../plugin/scripts/files.mjs"
import { blocksOf, buildPatch, keepCopy, pruneCopies, readText, splitFor, undo } from "../plugin/scripts/split.mjs"
import { SCRIPTS, git, project, put } from "./helpers/work-fixture.mjs"

const body = (n, eol = "\n") => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join(eol) + eol
const swap = (text, n, to) => text.replace(new RegExp(`^line ${n}(?=\\r?$)`, "m"), to)
const l1 = (s) => Buffer.from(s, "utf8").toString("latin1")
/** Texts → recorded steps: [owner, text after]. */
const steps = (base, ...edits) => {
  let prev = base
  return edits.map(([owner, post]) => ({ pre: prev, post: (prev = post), owner }))
}
const own = (base, list, working, item) => splitFor(blocksOf(list, base, working), item)

test("files.R5.S1 each change gets exactly its own blocks", () => {
  const base = body(30)
  const a = swap(base, 2, "from 067")
  const both = swap(a, 28, "from 073")
  const list = steps(base, ["67", a], ["73", both])
  assert.deepEqual(own(base, list, both, "73"), { own: swap(base, 28, "from 073"), count: 1, total: 2 })
  assert.equal(own(base, list, both, "67").own, a)
  assert.equal(own(base, list, both, "99"), null)
  const near = swap(swap(base, 14, "x"), 16, "y")
  assert.equal(own(base, steps(base, ["67", swap(base, 14, "x")], ["73", near]), near, "73").own, swap(base, 16, "y"), "one unchanged line between them is enough")
})

test("files.R5.S2 touching lines, or a line one change added and the other rewrote, are mixed", () => {
  const base = body(9)
  const mixed = (list, working) => own(base, list, working, "73").mixed?.map((b) => [b.from, b.to, [...b.owners].sort()])
  const a = swap(base, 4, "x")
  const b = swap(a, 5, "y")
  assert.deepEqual(mixed(steps(base, ["67", a], ["73", b]), b), [[4, 5, ["67", "73"]]])
  const added = base.replace("line 4\n", "line 4\nnew\n")
  const rewritten = added.replace("new\n", "newer\n")
  assert.deepEqual(mixed(steps(base, ["67", added], ["73", rewritten]), rewritten), [[5, 5, ["67", "73"]]])
  const again = swap(a, 4, "z").replace("x\n", "z\n")
  assert.deepEqual(mixed(steps(base, ["67", a], ["73", again]), again), [[4, 4, ["67", "73"]]], "the same line twice")
  const gone = a.replace("line 5\n", "")
  assert.deepEqual(mixed(steps(base, ["67", a], ["73", gone]), gone)?.[0][2], ["67", "73"], "a deletion next to an edit")
})

test("files.R5.S3 a user's edit, older edits and edits without a known text are nobody's", () => {
  const base = body(30)
  const mine = swap(base, 28, "from 073")
  const list = steps(base, ["73", mine])
  assert.deepEqual([...own(base, list, swap(mine, 2, "by hand"), "73").mixed[0].owners], [null])
  const older = swap(base, 2, "older")
  assert.deepEqual([...own(base, steps(older, ["73", swap(older, 28, "x")]), swap(older, 28, "x"), "73").mixed[0].owners], [null])
  assert.deepEqual([...own(base, [{ post: mine, owner: "73" }], mine, "73").mixed[0].owners], [null])
  const between = swap(mine, 10, "by hand")
  assert.ok(own(base, [...list, { pre: between, post: swap(between, 20, "z"), owner: "73" }], swap(between, 20, "z"), "73").mixed)
})

test("files.R5.S1 after the change's part is committed, the rest still has its owner", () => {
  const base = body(30)
  const a = swap(base, 2, "from 067")
  const both = swap(a, 28, "from 073")
  const list = steps(base, ["67", a], ["73", both])
  const head = own(base, list, both, "73").own
  assert.deepEqual(own(head, list, both, "67"), { own: both, count: 1, total: 1 })
  assert.equal(own(head, list, both, "73"), null)
  const more = swap(both, 15, "again 073")
  assert.equal(own(head, [...list, { pre: both, post: more, owner: "73" }], more, "73").own, swap(head, 15, "again 073"))
})

test("files.R5.S4 bytes survive: accents, Windows line ends, no final line break, odd paths", () => {
  for (const base of [l1("año\nb\nc\nd\né"), body(9, "\r\n").replace("line 5", l1("niño"))]) {
    const lines = base.split("\n")
    const a = [...lines.slice(0, -1), `${lines.at(-1)}!`].join("\n")
    const both = `top\n${a}`
    assert.equal(own(base, steps(base, ["73", a], ["67", both]), both, "73").own, a)
  }
  const patch = buildPatch("my dir/[a] ñ.ts", "1\n2\n3", "1\n2\nx")
  assert.ok(patch.startsWith(l1("diff --git a/my dir/[a] ñ.ts b/my dir/[a] ñ.ts\n--- a/my dir/[a] ñ.ts\t\n")))
  assert.ok(patch.endsWith("-3\n\\ No newline at end of file\n+x\n\\ No newline at end of file\n"))
  assert.throws(() => buildPatch("n.ts", "x\n", "x\n"), /no difference/)
})

test("undo: the text before an edit, or undefined when the hunks don't fit", () => {
  const h = (oldStart, newStart, ...lines) => ({ oldStart, newStart, lines, oldLines: 0, newLines: 0 })
  assert.equal(undo("a\nB\nc\n", [h(1, 1, " a", "-b", "+B", " c")]), "a\nb\nc\n")
  assert.equal(undo("a\r\nB\r\n", [h(1, 1, " a", "-b", "+B")]), "a\r\nb\r\n")
  assert.equal(undo("a\nc\n", [h(2, 1, "-b")]), "a\nb\nc\n", "a deletion alone names the line before it")
  assert.equal(undo("a\nb", [h(2, 2, "-x", "+b")]), "a\nx")
  assert.equal(undo(l1("ñ\n"), [h(1, 1, "-é", "+ñ")]), l1("é\n"))
  assert.equal(undo("1\nX\n3\n4\nY\n", [h(2, 2, "-2", "-2b", "+X"), h(6, 5, "-5", "+Y")]), "1\n2\n2b\n3\n4\n5\n")
  assert.equal(undo("other\n", [h(1, 1, "-b", "+B")]), undefined)
  assert.equal(undo("a\n", []), undefined)
})

test("random edits by two changes: own lines only, and both parts add up", () => {
  let seed = 7
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n
  let splits = 0
  for (let run = 0; run < 60; run++) {
    const base = Array.from({ length: 60 }, (_, i) => (i % 5 ? `row ${i}\n` : "}\n")).join("")
    let text = base
    const edits = []
    for (let k = 0; k < 4; k++) {
      const owner = rnd(2) ? "67" : "73"
      const lines = text.match(/.*\n/g)
      lines.splice(rnd(lines.length), rnd(3), ...Array.from({ length: rnd(3) }, (_, i) => (rnd(3) ? `${owner} ${run}.${k}.${i}\n` : "}\n")))
      edits.push([owner, (text = lines.join(""))])
    }
    const list = steps(base, ...edits)
    const r = { 67: own(base, list, text, "67"), 73: own(base, list, text, "73") }
    for (const [me, other] of [["67", "73"], ["73", "67"]]) {
      if (!r[me]?.own) continue
      splits++
      assert.doesNotMatch(r[me].own, new RegExp(`^${other} `, "m"))
      for (const line of text.match(new RegExp(`^${me} .*`, "gm")) ?? []) assert.ok(r[me].own.includes(`${line}\n`), line)
      // Committing one part leaves exactly the other's.
      const rest = own(r[me].own, list, text, other)
      if (rest?.own) assert.equal(rest.own, text)
    }
  }
  assert.ok(splits > 20, `${splits} splits`)
})

test("copies: secrets, binaries and big files are skipped; unneeded old ones are deleted", () => {
  const dir = project({ "a.ts": "a\n", ".env.local": "K=v\n", "b.bin": "a\0b", "big.txt": "x".repeat(1024 * 1024 + 1) })
  assert.deepEqual([".env.local", "b.bin", "big.txt", "none.ts", "a.ts"].map((f) => readText(dir, f)), [undefined, undefined, undefined, null, "a\n"])
  const [a, b, c] = ["a\n", "b\n", "c\n"].map((t) => keepCopy(dir, t))
  for (const n of [a, b]) utimesSync(join(dir, ".agent-kit/copies", `${n}.gz`), new Date(0), new Date(0))
  pruneCopies(dir, new Set([a]))
  assert.deepEqual(readdirSync(join(dir, ".agent-kit/copies")).sort(), [`${a}.gz`, `${c}.gz`].sort(), "a recent one may belong to an edit being recorded")
})

// ── through the hook and the CLI ─────────────────────────────────────────
const commit = (dir) => (git(dir, "add", "-A"), git(dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "c"))
const setup = (files) => {
  const dir = project({ ".gitignore": ".agent-kit/\n", ...Object.fromEntries(["067-old", "073-stock"].map((n) => [`work/changes/${n}/proposal.md`, `---\nid: ${n}\nstatus: in-progress\n---\n# ${n}\n`])), ...files })
  git(dir, "add", "-A")
  execFileSync("git", ["-C", dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "c"], { env: { ...process.env, GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" } })
  startRecord(dir)
  for (const [s, n] of [["O", "067-old"], ["A", "073-stock"]]) edit(dir, s, `work/changes/${n}/tasks.md`, () => "- [ ] T1\n")
  return dir
}
const patchOf = (a, b) => [...execFileSync("sh", ["-c", 'printf %s "$A" > "$D/a"; printf %s "$B" > "$D/b"; git diff --no-index -U3 "$D/a" "$D/b" || true'], { env: { ...process.env, A: a, B: b, D: execFileSync("mktemp", ["-d"], { encoding: "utf8" }).trim() }, encoding: "utf8" }).matchAll(/^@@ -(\d+)\S* \+(\d+)\S* @@.*\n((?:[ +\-\\].*\n?)*)/gm)].map((m) => ({ oldStart: +m[1], newStart: +m[2], lines: m[3].replace(/\n$/, "").split("\n") }))
/** An edit as Claude Code reports it, by Edit or by a shell command. */
function edit(dir, session, rel, change, shell = false) {
  const path = join(dir, rel)
  const before = existsSync(path) ? readFileSync(path, "utf8") : null
  const after = change(before ?? "")
  put(dir, rel, after)
  const hunks = patchOf(before ?? "", after)
  const input = shell
    ? { tool_name: "Bash", tool_input: { command: "x" }, duration_ms: 5, tool_response: { bashEditDiff: { changedFiles: [path], files: [{ filePath: path, hunks, ...(before === null ? { created: true } : {}) }], moreFiles: 0 } } }
    : { tool_name: "Edit", tool_input: { file_path: path }, tool_response: before === null ? { type: "create", structuredPatch: [] } : { structuredPatch: hunks } }
  const r = spawnSync("node", [join(SCRIPTS, "script-nudge.mjs")], { input: JSON.stringify({ cwd: dir, session_id: session, ...input }), encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, "")
}
const files = (dir, id) => spawnSync("node", [join(SCRIPTS, "work.mjs"), "files", id], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8" }).stdout
const PATCH = ".agent-kit/patches/073-stock.patch"

test("files.R5.S1 files.R5.S2 files.R5.S5 files.R5.S7 `work files` writes the patch, or says why a file is whole", () => {
  const dir = setup({ "help.ts": body(30), "mix.ts": body(30), "staged.ts": body(30), "my dir/[id].ts": body(30) })
  for (const f of ["help.ts", "my dir/[id].ts", "staged.ts"]) {
    edit(dir, "O", f, (t) => swap(t, 2, "from 067"))
    // A shell command within a second of another session's edit is unsure on purpose.
    if (f === "help.ts") Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100)
    edit(dir, "A", f, (t) => swap(t, 28, "from 073"), f === "help.ts")
  }
  edit(dir, "O", "mix.ts", (t) => swap(t, 4, "x"))
  edit(dir, "A", "mix.ts", (t) => swap(t, 5, "y"))
  edit(dir, "O", "new.ts", () => "1\n")
  edit(dir, "A", "new.ts", (t) => `${t}2\n`)
  git(dir, "add", "staged.ts")
  const index = readFileSync(join(dir, ".git/index")).toString("hex")
  const out = files(dir, "073")
  assert.match(out, /# Shared, only 073-stock's lines: 2 file\(s\)\n- help\.ts — 1 of 2 changed block\(s\); the rest: 067-old\n- my dir\/\[id\]\.ts/)
  assert.match(out, /\ngit apply --cached \.agent-kit\/patches\/073-stock\.patch\n/)
  assert.match(out, /mix\.ts — also 067-old \(can't be split, lines 4-5: 067-old \+ 073-stock\)/)
  assert.match(out, /new\.ts \(new\) — also 067-old \(a new file can't be split\)/)
  assert.match(out, /staged\.ts — also 067-old \(already staged\)/)
  const patch = readFileSync(join(dir, PATCH), "utf8")
  assert.match(patch, /^\+from 073$/m)
  assert.doesNotMatch(patch, /067/)
  assert.deepEqual(git(dir, "apply", "--numstat", "-z", PATCH).split("\0").filter(Boolean), ["1\t1\thelp.ts", "1\t1\tmy dir/[id].ts"], "git reads the patch")
  assert.equal(readFileSync(join(dir, ".git/index")).toString("hex"), index)

  // As after the command and a commit: the last commit has 073's lines, the tree has both.
  const both = readFileSync(join(dir, "help.ts"), "utf8")
  put(dir, "help.ts", swap(body(30), 28, "from 073"))
  commit(dir)
  put(dir, "help.ts", both)
  assert.match(files(dir, "067"), /# Only 067-old: 1 file\(s\)\n- help\.ts\n/)
  assert.doesNotMatch(files(dir, "073"), /help\.ts/)
  assert.equal(existsSync(join(dir, PATCH)), false, "an old patch doesn't stay")
})

test("files.R5.S3 a file with the user's own edit isn't split, and the output says so", () => {
  const dir = setup({ "help.ts": body(30) })
  edit(dir, "O", "help.ts", (t) => swap(t, 2, "from 067"))
  writeFileSync(join(dir, "help.ts"), swap(readFileSync(join(dir, "help.ts"), "utf8"), 15, "by hand"))
  edit(dir, "A", "help.ts", (t) => swap(t, 28, "from 073"))
  assert.match(files(dir, "073"), /help\.ts — also 067-old \(can't be split, line 15: nobody recorded\)/)
  assert.equal(existsSync(join(dir, PATCH)), false)
  assert.ok(readRecord(dir).some((e) => e.pre && e.post))
})

test("a project inside a repository: the patch has repository paths", () => {
  const dir = project({ ".gitignore": ".agent-kit/\n", "apps/web/agent-kit.json": "{}", "apps/web/a.ts": body(30), "apps/web/work/changes/067-old/proposal.md": "---\nstatus: draft\n---\n", "apps/web/work/changes/073-stock/proposal.md": "---\nstatus: draft\n---\n" })
  git(dir, "add", "-A")
  execFileSync("git", ["-C", dir, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "c"], { env: { ...process.env, GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z" } })
  const web = join(dir, "apps/web")
  startRecord(web)
  for (const [s, n, line] of [["O", "067-old", 2], ["A", "073-stock", 28]]) {
    edit(web, s, `work/changes/${n}/tasks.md`, () => "x\n")
    edit(web, s, "a.ts", (t) => swap(t, line, `from ${n}`))
  }
  assert.match(files(web, "073"), /# Shared, only 073-stock's lines: 1/)
  assert.match(readFileSync(join(web, PATCH), "utf8"), /^diff --git a\/apps\/web\/a\.ts b\/apps\/web\/a\.ts\n/)
})
