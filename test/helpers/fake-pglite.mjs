// A stand-in for @electric-sql/pglite written into a project's node_modules: tables are a
// list of names, `BOOM` fails, a snapshot is JSON. scripts/e2e/lab.mjs runs the real one.
import { put } from "./work-fixture.mjs"

const SOURCE = `
class PGlite {
  constructor(o) { this.ready = o.loadDataDir ? o.loadDataDir.text().then((t) => (this.tables = JSON.parse(t))) : Promise.resolve((this.tables = [])) }
  async exec(sql) {
    await this.ready
    if (/CREATE SCHEMA auth/.test(sql)) return
    const at = sql.indexOf("BOOM")
    if (at !== -1) throw Object.assign(new Error("boom happened"), { position: String(at + 1), where: "somewhere" })
    for (const [, safe, name] of sql.matchAll(/CREATE TABLE (IF NOT EXISTS )?(\\w+)/g)) {
      if (this.tables.includes(name)) { if (safe) continue; throw new Error('relation "' + name + '" already exists') }
      this.tables.push(name)
    }
  }
  async query(sql, params) {
    await this.exec(sql)
    return { rows: [{ tables: this.tables.join(",") }] }
  }
  async dumpDataDir() { await this.ready; return new Blob([JSON.stringify(this.tables)]) }
  async close() {}
}
module.exports = { PGlite }
`
export function installFakePGlite(dir, version = "0.0.1") {
  put(dir, "package.json", "{}")
  put(dir, "node_modules/@electric-sql/pglite/package.json", JSON.stringify({ name: "@electric-sql/pglite", version, main: "index.js" }))
  put(dir, "node_modules/@electric-sql/pglite/index.js", SOURCE)
  put(dir, "node_modules/@electric-sql/pglite/contrib/pgcrypto.js", "module.exports = { pgcrypto: {} }")
}
