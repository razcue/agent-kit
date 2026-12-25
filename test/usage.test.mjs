import assert from "node:assert/strict"
import { test } from "node:test"
import { addDirectRuns } from "../plugin/scripts/usage.mjs"

test("scripts.R4.S1 direct runs add to the logged ones; old, unknown and broken lines are skipped", () => {
  const scripts = [{ rel: "scripts/db/seed.mjs", name: "seed" }]
  const since = Date.parse("2026-12-01T00:00:00Z")
  const line = (at, script) => JSON.stringify({ at, script })
  const lines = [line("2026-12-02T00:00:00Z", "scripts/db/seed.mjs"), line("2026-11-02T00:00:00Z", "scripts/db/seed.mjs"), line("2026-12-02T00:00:00Z", "scripts/gone.mjs"), "{broken", ""]
  const stats = addDirectRuns(new Map([["seed", { runs: 2, failures: 1, last: 5 }]]), lines, scripts, since)
  assert.deepEqual([...stats], [["seed", { runs: 3, failures: 1, last: Date.parse("2026-12-02T00:00:00Z") }]])
  assert.equal(addDirectRuns(new Map(), lines, scripts, since).get("seed").runs, 1)
})
