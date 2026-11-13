---
status: done # in-progress | parked | done
---
# Configuration reference lists every agent-kit.json field
Assumed business rules: none
- [x] Test: every field `init` writes is in `CONFIG_FIELDS` (test/site.test.mjs)
  - evidence: red — missing qa.forbiddenHosts, qa.devUrl, db.targets, db.migrationsDir
- [x] Add the four fields, mention the commit skills under `commitConvention`, browser guard on the homepage (EN + ES)
  - evidence: `npm test` → 262 passed; `docs.mjs check` ✓
