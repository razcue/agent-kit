# Knowledge log

<!-- appended by `knowledge.mjs index` -->

## 2026-11-13
- added meta/interaction-defaults — Ask choices as click options (AskUserQuestion), at most 4 per round, recommended first; explain and write docs in the profile language, another language only when the user asks.

## 2026-10-10
- changed meta/work-lanes — Answer (read-only), Fast-track (≤3 files, no schema/permission/money) or Spec (proposal + deltas → approval → verified scenarios → merged living specs).

## 2026-10-10
- changed meta/ears-requirements — Each living-spec requirement is one EARS sentence (The/When/While/If…then/Where …, the <system> shall …): concrete system, one behaviour, measurable.
- changed meta/gherkin-scenarios — Requirements have Given/When/Then scenarios with one ZOMBIES tag; they are the acceptance tests — a test proving one starts its name with the scenario id.
- changed meta/work-lanes — Answer (read-only), Fast-track (≤3 files, no schema/permission/money) or Spec (change: proposal + deltas → approval → verified scenarios → merge into living specs).

## 2026-10-10
- added meta/ears-requirements — Every living-spec requirement is one EARS sentence — The <system> shall …; When <trigger>, …; While <state>, …; If <condition>, then …; Where <feature>, … — concrete system, one behaviour, measurable.
- added meta/gherkin-scenarios — Each requirement has Given/When/Then scenarios (`#### cap.R1.S1 — name @tag`), one ZOMBIES tag each; a test proving a scenario starts its name with the id, otherwise a ✅ row — the scenarios are the acceptance tests and the QA checklist.
- changed meta/work-lanes — Every request is Answer (read-only), Fast-track (≤3 files, no schema/permission/money change) or Spec (a change — proposal + delta specs → approval → tasks → verified scenarios → merged into the living specs); method SDD or SDD + TDD (tests first).
