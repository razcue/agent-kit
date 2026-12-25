import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { matches, ownWords, words } from "../plugin/scripts/recall.mjs"
import { SCRIPTS, project, put } from "./helpers/work-fixture.mjs"

const entry = (name, summary = "Something else entirely.", tags = [], extra = "") => `---\nname: ${name}\ntype: concept\nstatus: active\ntags: [${tags.join(", ")}]\nsummary: ${summary}\n${extra}---\n\nThe body of ${name}.\n`
const OTHERS = ["reparto-rutas", "precios-lista", "usuarios-roles", "almacen-lotes", "bitacora-avisos"]
const setup = (entries = {}) => {
  const dir = project()
  for (const n of OTHERS) put(dir, `.knowledge/business/${n}.md`, entry(n))
  for (const [n, text] of Object.entries(entries)) put(dir, `.knowledge/business/${n}.md`, text)
  return dir
}
const env = (dir) => ({ ...process.env, CLAUDE_PROJECT_DIR: dir, AGENT_KIT_HOME: dir, XDG_CONFIG_HOME: dir })
const send = (dir, prompt, session = "s1") => {
  const r = spawnSync("node", [join(SCRIPTS, "recall.mjs")], { input: JSON.stringify({ cwd: dir, session_id: session, prompt }), encoding: "utf8", env: env(dir) })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, "")
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : ""
}
const names = (text) => [...text.matchAll(/^- .*\/([\w-]+)\.md — /gm)].map((m) => m[1])
const CLOSING = { "op-cierre-diario": entry("op-cierre-diario", "How a day is closed.") }

test("knowledge.R2.S1 a clear match adds the name and summary, not the text", () => {
  const text = send(setup(CLOSING), "the cierre diario totals are wrong")
  assert.deepEqual(names(text), ["op-cierre-diario"])
  assert.match(text, /How a day is closed\./)
  assert.doesNotMatch(text, /The body/)
})

test("knowledge.R2.S2 no clear match: silent", () => {
  const dir = setup({ ...CLOSING, "cierre-empresa": entry("cierre-empresa"), "ajustes-cierre": entry("ajustes-cierre") })
  for (const p of ["yes, go on", "", "migration applied on dev, run the tests", "I opened the cierre", "a prompt about nothing recorded"]) assert.equal(send(dir, p), "", p)
})

test("knowledge.R2.S3 at most 3, the best first", () => {
  const topics = ["cobro-divisa", "saldo-inicial", "merma-tonel", "pedido-censo", "chofer-carro", "socio-reparto", "turno-caja", "regalia-compra"]
  const many = Object.fromEntries(topics.map((n) => [n, entry(n, n === "turno-caja" ? "Who counts the efectivo." : "x")]))
  const got = names(send(setup(many), `${topics.join(" ").replaceAll("-", " ")} efectivo`))
  assert.equal(got.length, 3)
  assert.equal(got[0], "turno-caja")
})

test("knowledge.R2.S4 once per session; again after a compaction", () => {
  const dir = setup(CLOSING)
  assert.notEqual(send(dir, "cierre diario"), "")
  assert.equal(send(dir, "cierre diario again"), "")
  assert.notEqual(send(dir, "cierre diario", "s2"), "", "another session")
  spawnSync("node", [join(SCRIPTS, "session-start.mjs")], { cwd: dir, input: JSON.stringify({ source: "compact", session_id: "s1" }), env: env(dir) })
  assert.notEqual(send(dir, "cierre diario"), "")
})

test("knowledge.R2.S5 only the user's own words count", () => {
  const dir = setup(CLOSING)
  for (const p of ["<task-notification>cierre diario</task-notification>", '<cross-session-message from="x">cierre diario</cross-session-message>', "look at this <pasted_content id=\"a1\">cierre diario</pasted_content id=\"a1\">", "```\ncierre diario\n```"]) assert.equal(send(dir, p), "", p)
  assert.match(ownWords('<pasted_content id="a">x</pasted_content id="a"> cierre diario'), /cierre diario/)
})

test("knowledge.R2.S6 accents, case and plurals", () => {
  const dir = setup({ "facturacion-mensual": entry("facturacion-mensual", "x", ["facturación"]) })
  assert.deepEqual(names(send(dir, "La FACTURACION mensual")), ["facturacion-mensual"])
  assert.deepEqual([...words("Facturación, facturas y pedidos")], ["facturacion", "factura", "pedido"])
  assert.deepEqual(matches("facturación", []), [])
})

test("knowledge.R3.S1 a broken entry, a broken state file or a bad input never gets in the way", () => {
  const dir = setup(CLOSING)
  mkdirSync(join(dir, ".knowledge/business/broken.md")) // can't be read as a file
  put(dir, ".agent-kit/recall.json", "not json")
  assert.deepEqual(names(send(dir, "cierre diario")), ["op-cierre-diario"])
  const r = spawnSync("node", [join(SCRIPTS, "recall.mjs")], { input: "not json", encoding: "utf8" })
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""])
  rmSync(join(dir, ".knowledge"), { recursive: true })
  assert.equal(send(dir, "cierre diario", "s3"), "", "no knowledge")
})
