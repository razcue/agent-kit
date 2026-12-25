import assert from "node:assert/strict"
import { test } from "node:test"
import { isLabTest, isLogic, isTest } from "../plugin/scripts/tdd.mjs"

test("lab.R2.S3 a database lab test is neither logic without a test nor a file for the test runner", () => {
  for (const f of ["tests/db/012-stock.lab.mjs", "apps/app/tests/db/x.lab.mjs"]) assert.deepEqual([isLabTest(f), isTest(f), isLogic(f)], [true, false, false], f)
  for (const f of ["tests/db/helper.mjs", "src/stock.lab.mjs", "tests/db/x.lab.ts"]) assert.equal(isLabTest(f), false, f)
  assert.equal(isLogic("server/utils/stock.mjs"), true)
})
