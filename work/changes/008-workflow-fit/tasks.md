# Tasks — Fit the workflow to how the user works

- [x] T1 (commits.R5.S1 commits.R5.S2) test: `commitlint` script added or kept; `wip` accepted, unknown type refused
  - evidence: `node --test test/commit.test.mjs` → red (3 failed) before T2
- [x] T2 (commits.R5.S1 commits.R5.S2) implement: `withCommitTooling`, `COMMITLINT_CONFIG` type-enum, `TYPES` + `wip`
  - evidence: `node --test test/commit.test.mjs` → 38 passed; parity row `wip: stuff` now valid under the kit's config
- [x] T3 (commits.R4.S1 commits.R4.S2 commits.R4.S3) test: guard scenarios named by id (behaviour exists)
  - evidence: passed on first run (existing guard behaviour, now traced)
- [x] T4 (commits.R1.S1–S4) test: init installs one commit skill, swaps it with a backup, plugin has none, uninstall removes it
  - evidence: `node --test test/commits-init.test.mjs` → 4 failed (red)
- [x] T5 (commits.R1.S1–S4) implement: `COMMIT_SKILLS`, `Writer.remove`, templates, uninstall, delete the plugin skill
  - evidence: `node --test test/commits-init.test.mjs test/commit.test.mjs` → 42 passed
- [x] T6 (commits.R2 commits.R3) write both commit skills (learned style, hand-off, WIP, preflight stop); a skill-text test; trigger case
  - evidence: `test/skill-text.test.mjs` commits.R2/R3 passed; `triggers.mjs --only commit-conventional,commit-free` → ✓ ✓ (haiku)
- [x] T7 (qa.R13.S1–S3) test: `--prod-hosts` / `--dev-url` stored as hosts, defaults, kept on upgrade
  - evidence: `node --test test/qa-init.test.mjs` → 3 failed (red)
- [x] T8 (qa.R13.S1–S3) implement: flags, questions, `DEFAULT_QA`, help
  - evidence: `npm test` → qa-init all passed
- [x] T9 (qa.R14.S1–S7) test: browser-guard pure functions + hook process
  - evidence: `test/browser-guard.test.mjs` written before the hook
- [x] T10 (qa.R14.S1–S7) implement: `browser-guard.mjs`, `hooks.json` (matcher checked against the docs)
  - evidence: 8 passed; code.claude.com/docs/en/hooks.md: matcher with `(`/`|` is an unanchored JS regex, exit 2 blocks and stderr is the reason
- [x] T11 (qa.R12.S1–S3) write the `qa` skill; skill-text test; trigger case; `EXPECTED_SKILLS`
  - evidence: skill-text qa.R12 passed; `triggers.mjs --only qa` → ✓; `live.mjs` → PASS, 11 skills
- [x] T12 (lanes.R1–R4) update spec / feature / start skills, add `interaction-defaults`; skill-text tests
  - evidence: `node --test test/skill-text.test.mjs` → 6 failed (red), then 9 passed
- [x] T13 docs EN + ES, `docs.mjs sync` + `stamp`, CHANGELOG
  - evidence: `docs.mjs check` → ✓ docs complete and current in every locale; generator fixed (commit-skill origin, `|` escaped in the hooks table)
- [x] T14 verify: `npm test`, `node scripts/e2e/live.mjs`, `node scripts/e2e/triggers.mjs`
  - evidence: `npm test` → 233 passed; `live.mjs` → PASS; triggers (haiku) commit-conventional ✓ commit-free ✓ qa ✓; feature ✗ on haiku with both old and new description (pre-existing), ✓ on sonnet
  - template check: scaffolded a blank conventional project, `npm install`, real commitlint: `wip(app): …` exit 0, `foo(app): x` exit 1, `feat(app): …` exit 0

## Verification
| Scenario | Evidence (test or check) | Result |
|----------|--------------------------|--------|
| commits.R1.S1–S4 | `test/commits-init.test.mjs` | ✅ |
| commits.R2.S1–S3 | `test/skill-text.test.mjs` (rule in both skills) | ✅ |
| commits.R3.S1–S4 | `test/skill-text.test.mjs`; trigger eval ✓ for both skills | ✅ |
| commits.R4.S1–S3 | `test/commit.test.mjs` | ✅ |
| commits.R5.S1–S2 | `test/commit.test.mjs`; real commitlint in a scaffolded project | ✅ |
| qa.R12.S1–S3 | `test/skill-text.test.mjs`; trigger eval ✓ | ✅ |
| qa.R13.S1–S3 | `test/qa-init.test.mjs` | ✅ |
| qa.R14.S1–S7 | `test/browser-guard.test.mjs` | ✅ |
| lanes.R1.S1–S4 | `test/skill-text.test.mjs` | ✅ |
| lanes.R2.S1–S2 | `test/skill-text.test.mjs` | ✅ |
| lanes.R3.S1–S2 | `test/skill-text.test.mjs` | ✅ |
| lanes.R4.S1 | `test/skill-text.test.mjs` | ✅ |
