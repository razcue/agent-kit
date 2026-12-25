import assert from "node:assert/strict"
import { test } from "node:test"
import { analyze, duplicateMigrations } from "../plugin/scripts/preflight.mjs"

const report = (extra) => analyze({ status: new Map(), added: new Map(), ...extra })

test("preflight.R3.S1 preflight.R3.S2 duplicate migration numbers: only when one of them is new", () => {
  const files = ["m/migrations/202611020000_a.sql", "m/migrations/202611020000_b.sql", "m/migrations/202611030000_c.sql", "other/migrations/202611030000_d.sql"]
  assert.deepEqual(duplicateMigrations(files, new Map([[files[1], "?"]])), [[files[0], files[1]]])
  assert.deepEqual(duplicateMigrations(files, new Map()), [])
  assert.deepEqual(duplicateMigrations(files, new Map([[files[2], "A"]])), [], "another folder is another sequence")
})

test("preflight.R2.S1 preflight.R3.S1 both are warnings, never violations", () => {
  const r = report({ fetchAge: 40, sameNumber: [["m/migrations/1_a.sql", "m/migrations/1_b.sql"]] })
  assert.match(r.warnings.join("\n"), /was 40 days ago/)
  assert.match(r.warnings.join("\n"), /1_a\.sql.*1_b\.sql/)
  assert.deepEqual(r.violations, [])
  for (const fetchAge of [null, 0, 7]) assert.deepEqual(report({ fetchAge }).warnings, [], String(fetchAge))
})
