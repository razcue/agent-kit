// Behaviour that lives in skill text: the rule must be written where the agent reads it.
// The model following it is checked by scripts/e2e/triggers.mjs and live runs.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { parseFrontmatter } from "../plugin/scripts/knowledge.mjs"

const ROOT = fileURLToPath(new URL("../", import.meta.url))
const read = (rel) => readFileSync(`${ROOT}${rel}`, "utf8")
const skill = (name) => read(`plugin/skills/${name}/SKILL.md`)
const commitSkills = ["commit-conventional", "commit-free"].map((n) => read(`templates/skills/${n}/SKILL.md`))

test("lanes.R1.S1 lanes.R1.S2 lanes.R1.S4 spec and feature list assumed business rules before code", () => {
  for (const name of ["spec", "feature"]) {
    const text = skill(name)
    assert.match(text, /Assumed business rules/, name)
    assert.match(text, /no code/i, `${name}: no code before the answers`)
    assert.match(text, /none/, `${name}: an empty list says none`)
    assert.match(text, /at most 4/, `${name}: rounds of at most 4`)
  }
})

test("lanes.R1.S3 a corrected rule becomes business knowledge", () => {
  for (const name of ["spec", "feature"]) assert.match(skill(name), /business` knowledge|`business` entry|\.knowledge\/business/, name)
})

test("lanes.R2.S1 lanes.R2.S2 feature holds a list of cosmetic tweaks; a non-cosmetic item goes to spec", () => {
  const text = skill("feature")
  assert.match(text, /cosmetic/i)
  assert.match(text, /one task (per|each)/i)
  assert.match(text, /however many files/i)
  assert.match(text, /spec` (skill|lane)/)
})

test("lanes.R3.S1 interaction-defaults ships as global meta knowledge", () => {
  const { data, body } = parseFrontmatter(read("plugin/knowledge/meta/interaction-defaults.md"))
  assert.equal(data.name, "interaction-defaults")
  assert.match(`${data.summary} ${body}`, /click options/i)
  assert.match(`${data.summary} ${body}`, /at most 4/)
  assert.match(body, /[Rr]ecommended.*first/)
  assert.match(read("plugin/knowledge/meta/index.md"), /\[\[interaction-defaults\]\]/)
})

test("lanes.R3.S2 skills that ask questions use click options, at most 4 per round", () => {
  for (const name of ["start", "spec", "feature", "qa"]) {
    assert.match(skill(name), /click options/i, name)
    assert.match(skill(name), /at most 4/, name)
  }
})

test("lanes.R4.S1 replies in the profile language; another language only when asked", () => {
  const { body } = parseFrontmatter(read("plugin/knowledge/meta/interaction-defaults.md"))
  assert.match(body, /profile language/)
  assert.match(body, /only when the user asks/)
})

test("qa.R12.S1 qa.R12.S2 qa.R12.S3 the qa skill asks about recording before the browser, records results, asks for a missing dev URL", () => {
  const text = skill("qa")
  const ask = text.indexOf("Record the run as a GIF")
  assert.ok(ask > 0 && ask < text.indexOf("## 2. Run"), "recording asked before the run")
  assert.match(text, /qa\.mjs run/)
  assert.match(text, /`pass` · `fail`/)
  assert.match(text, /qa\.devUrl` in `agent-kit\.json` is missing/)
})

test("commits.R2.S1 commits.R2.S2 commits.R2.S3 both commit skills learn the style once and follow the entry", () => {
  for (const text of commitSkills) {
    assert.match(text, /\.knowledge\/stack\/commit-style\.md/)
    assert.match(text, /git log -20/)
    assert.match(text, /never re-read the log/)
    assert.match(text, /No commits yet → no entry/)
  }
})

test("commits.R3.S1 commits.R3.S2 commits.R3.S3 commits.R3.S4 commit-message requests, hand-off, WIP, preflight stop", () => {
  for (const text of commitSkills) {
    const { data } = parseFrontmatter(text)
    assert.match(data.description, /give me a commit message/)
    assert.match(data.description, /WIP/)
    assert.match(text, /read-only\*\*: don't run git/)
    assert.match(text, /give no commit command until it is resolved/)
  }
  assert.match(commitSkills[0], /\*\*`wip`\*\*/)
  assert.match(commitSkills[1], /`WIP:`/)
})

test("resume.R6.S1 resume.R6.S2 feature and spec park the active item on a topic switch, not on the same topic", () => {
  for (const name of ["feature", "spec"]) {
    const text = skill(name)
    assert.match(text, /work\.mjs park <id> --note/, name)
    assert.match(text, /one line/, name)
    assert.match(text, /continu\w+ the active item[^.]*does not park/i, name)
  }
})

test("database.R8.S2 prod-fix orders the four steps, stops for the user's result, refuses after a failed simulation or guard", () => {
  const text = read("templates/skills/prod-fix/SKILL.md")
  const at = (s) => text.indexOf(s)
  assert.ok(at("## 1. Detect") < at("## 2. Dry run") && at("## 2. Dry run") < at("## 3. Apply") && at("## 3. Apply") < at("## 4. Verify"))
  assert.equal((text.match(/\*\*stop\*\*/g) ?? []).length, 3)
  assert.match(text, /Never move on after a failed or unexpected simulation/)
  assert.match(text, /If the guard fires, go back to step 1/)
  assert.match(text, /Never run anything against production yourself/)
  assert.match(text, /`env` knowledge entry/)
})

test("database.R9.S1 database.R9.S2 the stack skill sends database checks to the lab, then a real target, never a harness for one session", () => {
  const ref = read("templates/skills/stack-nuxt-supabase/references/db-checks.md")
  for (const cmd of ["agent-kit db lab test", "agent-kit db lab migration", "agent-kit db migration", "agent-kit db run", "agent-kit db applied"]) assert.match(ref, new RegExp(cmd), cmd)
  assert.match(ref, /scripts\/db\//)
  assert.match(ref, /@tags[^\n]*(local|dev)/)
  assert.match(ref, /tests\/db\//)
  assert.match(ref, /roles, `pg_cron` runs, concurrency and timing/)
  assert.match(ref, /Don't build another/)
  assert.match(ref, /ask the user/i)
  assert.match(read("templates/skills/stack-nuxt-supabase/SKILL.md"), /references\/db-checks\.md/)
})
