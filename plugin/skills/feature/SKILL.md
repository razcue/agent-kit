---
name: feature
description: Use BEFORE making any small code change — a fix, a tweak, a small UI addition (≤3 files, no schema, permission or money change), or a list of cosmetic tweaks. Opens a work/features file with goal, tasks and evidence so the work survives session restarts. Triggers: "fix", "tweak", "small change", "change X to Y", "add X to the page". Bigger or riskier work → `spec` skill.
---

# Fast-track lane

0. **Another item active?** If the session context lists active work and this request is unrelated (a new topic, an urgent fix elsewhere), park it first: `node <scripts>/work.mjs park <id> --note "<where it stopped>"`, and tell the user in one line ("Parked 012 bots; next: test the SMS channel"). A request that continues the active item (a fix inside it, its next task) does not park it. Parked work comes back with `work.mjs resume <id | words>`.
1. **Check the lane.** More than ~3 files, a migration, a permission or a money rule → stop and use the `spec` skill instead. Say so in one line.
   - **A list of cosmetic tweaks** (labels, spacing, alignment, column order, icons, formats, texts — no schema, permission, money or business-rule change) stays here as one feature file, one task per item, however many files they touch. An item that isn't cosmetic goes to the `spec` lane on its own; say which in one line and carry on with the rest.
2. **Open a feature file** with `node <scripts>/work.mjs new feature <slug> [--title "…"]` (next free number, updates the board) — skip it only for a one-line edit. It looks like:
   ```markdown
   ---
   status: in-progress # in-progress | parked | done
   ---
   # <Goal in one line>
   Assumed business rules: none
   - [ ] <task>
     - evidence: <command → result, or what you checked>
   ```
3. **Assumed business rules.** List under the goal every business rule the change depends on that the user didn't state and no knowledge entry records — or "none". If there are any, ask them as click options (AskUserQuestion: your reading, recommended first, plus the likely alternatives), at most 4 per round, and write no code until each is answered. A rule the user corrects replaces the line and becomes a `business` knowledge entry (`knowledge` skill).
4. **Do the work.** Follow existing patterns and the knowledge entries listed at session start. If the method is **SDD + TDD**, any logic change goes through the `tdd` loop (failing test first); in **SDD**, add or update a test when the change has logic. Helper scripts go through the `scripts` skill.
5. **Keep the living spec true.** If the change alters behaviour a living spec describes (`work/specs/<capability>/spec.md`), edit it in place in the same notation (`spec` skill `references/notation.md`): reword the requirement's EARS sentence or a scenario, or add a scenario with an id from `specs.mjs next <cap>.R<n>`. A new requirement or capability is not fast-track → `spec` skill. Run `specs.mjs lint <cap>`, then `qa.mjs sync` when the project has a QA checklist; a test proving the scenario starts its name with the id. A scenario whose steps change takes its test with it: preflight blocks if only one of them changed.
6. **Tick tasks only with evidence**: the check you ran and its result, written under the task.
7. **Finish**: run the project checks (AGENTS.md), set `status: done` (a new session sees active work files automatically, so keep `status` and the next open task accurate), and tell the user what changed and anything they must do (under the project's git flow). A new lasting fact → `knowledge` skill.
