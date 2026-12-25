import assert from "node:assert/strict"
import { test } from "node:test"
import { FILES, PGLITE } from "./lab.mjs"

// The script itself needs npm and a real PGlite; it runs at release time, like live.mjs.
test("e2e lab: an exact PGlite version, and a project with migrations and tests", () => {
  assert.match(PGLITE, /^\d+\.\d+\.\d+$/)
  assert.ok(Object.keys(FILES).filter((f) => f.startsWith("migrations/")).length >= 3)
  assert.equal(FILES["tests/db/a.lab.mjs"], FILES["tests/db/b.lab.mjs"], "the same inserts, to prove isolation")
})
