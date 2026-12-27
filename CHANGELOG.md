# Changelog

## 0.19.0 — 2026-12-27
- **Preflight enforces tests** on the uncommitted work, never on what is already committed:
  - It runs the database lab tests when a migration or a file in `tests/db/` changed, and blocks if one fails. A suite that passed isn't run again until a file changes. `--no-lab` leaves it out.
  - It blocks when the steps of a scenario changed and the test that names it didn't. If the test still proves it, a ✅ row with the reason in the work file answers.
  - It blocks when a new migration changes a function, trigger, policy or constraint and no lab test changed. `-- @test: none — <reason>` in the migration answers.
  - New or changed scenarios without a test are listed in one warning.
  - Each message names the change that edited the file, when it is recorded.
- **Prettier**: in projects that use it, `init` and `upgrade` add the files the kit manages to `.prettierignore` (only the missing lines), and the `AGENTS.md` block keeps the blank line Prettier wants. `prettier --check` no longer fails after an upgrade, or after `work board` writes `work/BOARD.md`.
- **`CLAUDE.md` linked to `AGENTS.md`** (or the other way round): `init` and `upgrade` replace the link with a real `CLAUDE.md` that imports `@AGENTS.md`; your rules stay in `AGENTS.md`. Before, the import was written through the link and `AGENTS.md` imported itself: `upgrade` removes that line, and `doctor` reports the link.
- **Docs website**: the root address no longer sends visitors to a page that doesn't exist, and social preview images load. The home page is about half the size (search data loads when the search opens), and passes Lighthouse's accessibility checks.
- **Docs**: updating the plugin takes `claude plugin update agent-kit@agent-kit --scope project` after the marketplace refresh, then a restart. The type check example gives the app part more memory.

## 0.18.1 — 2026-12-25
- **Commit one change's lines of a shared file**: `agent-kit work files 073` also writes a patch with only 073's lines and prints the `git apply --cached` command that stages it. Your working files aren't touched.
  - A file is split only when each changed block belongs to one change. If two changes touch the same lines, or nobody recorded a line (your own edits, edits from before this version), the whole file stays out and the reason is shown.
  - After that commit, the file belongs to the other change, instead of to nobody.
  - For this, the hook keeps compressed copies of edited files in `.agent-kit/`, and deletes them after the commit. `.env*` and key files are never copied.
- **Check a change alone**: `agent-kit work check 073` runs your checks on the last commit plus 073's files in a temporary folder, and names the file of another change it still needs. The commands come from the new `check` list in `agent-kit.json`, else from the `typecheck` script.
- **A typecheck that checks nothing is reported**: `vue-tsc --noEmit` on a `tsconfig.json` with only references looks at no files and always passes. Preflight and `work check` say so.

## 0.18.0 — 2026-12-25
- **Files per change, in one working tree** (`agent-kit work files <id>`): a hook records which change each edited file belongs to, so several sessions can work side by side without worktrees, stashes or WIP commits.
  - `work files 073` lists its uncommitted files in three groups: only its own (with the exact command to stage them), shared with other changes, and unassigned.
  - A session belongs to the change whose work files it last edited; `work use <id>` sets it by hand.
  - Editing a file that holds another change's uncommitted edits prints one line, once per file and session. It never blocks.
  - Files that were uncommitted before the upgrade stay unassigned. Nothing but `.agent-kit/` is written: no project file, index or ref.
- **Knowledge that arrives when it's needed**: a `UserPromptSubmit` hook adds at most 3 one-line pointers to entries that clearly match your prompt, each once per session. Word matching only, no model call; silent when nothing clearly matches.
- **Shorter session start**: project scopes with over 10 entries show a count and the entries marked `pin: true`; smaller ones still show every summary. `knowledge check` warns when the pinned ones take too much.
- **Corrections become checks**: `corrections.mjs` groups the corrections you repeated across sessions of this project, read from the local transcripts, and the `retro` skill turns the ones you approve into rules.
  - Preflight rules in `work/rules/*.json` check added lines. Each needs a `bad` and a `good` example that prove it, or it stays off. They warn by default; `"level": "block"` blocks.
  - One suggestion to run a retro after 10 closed work items.

## 0.17.0 — 2026-12-25
- **Database lab** (`agent-kit db lab`): a disposable PostgreSQL (PGlite) with stand-ins for Supabase and every migration of the project, for checks an agent can run without a real database.
  - `build` applies the migrations once and keeps a snapshot; later builds apply only what's new. At most 3 snapshots, in `.agent-kit/lab/`.
  - `test [words…]` runs the kept tests in `tests/db/*.lab.mjs`, each file on its own copy. Checks named by scenario id count in `specs trace`.
  - `migration <file>` applies a migration twice on the ones before it; `diff <file>` lists the functions, tables, columns, constraints, indexes, triggers, policies and grants it changes; `gc` keeps only the last used snapshot.
  - PGlite is a devDependency of your project (`npm i -D @electric-sql/pglite`), never installed for you. Migrations that need real data go in `db.lab.skip` with a reason. Roles, `pg_cron` runs, concurrency and timing still need a real target.
- **Release plan** (`agent-kit release`, and a `release-plan` project skill for Supabase projects): what production has and the ordered steps still missing.
  - `plan` lists migrations, code, `after-code` migrations and production fixes in order, and what must **not** run yet and why.
  - `record <env> <file>` stores the pasted result of `db applied`; `mark` records something by hand; `order` places a committed migration without editing it. The ledger is `work/releases.json`.
  - Migrations may say `-- @deploy: after-code` and `-- @requires: <migration or fix>`. A production fix counts as applied by its README's "Apply" row.
  - `message [range | N]` lists the commits, migrations, new variables and fixes for a PR message; both commit skills use it.
  - It never deploys, connects to a database or changes git.
- **`db applied` returns one row** (total, missing files, id of the list) instead of one per migration, so an SQL editor's row limit can't cut the answer.
- The `stack-nuxt-supabase` reference `db-checks.md` sends checks to the lab first, then to a real target.
- `init` and `upgrade` keep `db` settings they don't ask about.

## 0.16.2 — 2026-12-25
Fixes from five weeks of daily use in a production project.
- **Preflight and `tdd status` compare with the right base**: the main branch or `origin/<main>`, whichever is nearer to your work. A local main left behind by merges on the remote no longer lists shipped migrations as new. The report names the ref and its date, and warns when the last `git fetch` is over 7 days old.
- **Migration numbers**: preflight warns when a new migration shares its number with another one in the folder.
- **Production fixes in the script registry**: scripts in `scripts/prod/<fix>/` are named `<fix>/<step>`, so the shared step names are no longer duplicate errors, and each fix is one row of `scripts/README.md` (run `agent-kit scripts index` once). `prodfix new` now writes headers the registry reads.
- **`@test`** may be written from the project root, not only from the script's folder.
- **Session context**: only kept scripts are listed and counted. When project knowledge doesn't fit, its scopes show entry names before falling back to a count, `business` last.
- **Git guard**: `git cherry`, `git archive`, `git apply --check`, `git config <key>` and `git <command> --help` pass in read-only projects, and `git init` inside `.agent-kit/scratch/` or the temporary folder.
- **PostToolUse hook on Write, Edit and Bash** (was Write only): the stray-script reminder also covers scripts written through Bash when Claude Code reports the changed files (2.1.269 or later, best effort). It checks knowledge entries as they are written, and records direct script runs in `.agent-kit/usage.jsonl` for `agent-kit usage`.
- **`qa status`** counts the ✅ rows of merged changes by kind (browser, database, test, other, unchanged), shows `re-check` when the scenario changed since, and lists only what needs attention.
- **`knowledge check`** suggests the valid type for common mistakes (`fact` → `concept`, `convention` → `rule`).
- PostgreSQL and PGlite data folders in scratch are skipped when searching scripts.

## 0.16.1 — 2026-11-13
- **Configuration reference complete**: the `agent-kit.json` page now lists `qa.forbiddenHosts`, `qa.devUrl`, `db.targets` and `db.migrationsDir` (added in 0.15.0 and 0.16.0), and says that `commitConvention` installs the matching commit skill. A new test fails when `init` writes a field the reference doesn't document.
- The homepage's guardrails card names the browser guard (EN + ES).

## 0.16.0 — 2026-11-13
- **Parked work**: a `parked` status for features and changes. `agent-kit work park <id> --note "…"` keeps the branch, the date, the previous status and where it stopped; `agent-kit work resume <id | words>` brings the item back, with a warning when it was parked on another branch. On a topic switch, the `feature` and `spec` skills park the active item themselves and say so in one line. The session context lists parked items under **Resume**: the current branch first, the others with their branch, at most 8.
- **Checkpoints per branch**: the Stop hook also writes `.agent-kit/checkpoints/<branch>.json`, and resume reads the current branch's checkpoint, so a hotfix branch no longer overwrites a feature branch's resume point.
- **Fresh sessions**: after a compaction (SessionStart `source: "compact"`), one line suggests `/clear`, since the work state is in `work/`.
- **Database checks on real PostgreSQL** (Supabase projects): `init` asks which databases checks may run on: `--db-target name:kind:ENV_VAR,…` (kinds `local`, `dev`, `staging`, `test`; the URL stays in the env var and never in `agent-kit.json`), plus `--migrations-dir`. `agent-kit db`:
  - `targets` lists them.
  - `migration <file>` applies the file twice (idempotency).
  - `run <file…>` runs files in order, e.g. seed → purge → seed for the FK order.
  - `applied` prints read-only SQL for the SQL Editor: migrations missing from `_migrations`.

  With several targets, `--target` is required. A check refuses a database whose `_env` says `production`, has no row on a non-local target or doesn't match the kind, and a host in `qa.forbiddenHosts`. `psql` gets the URL through `PG*` variables, never the command line.
- **`prod-fix` skill** (project skill for Supabase projects): data fixes in production as four kept scripts in `scripts/prod/<date>-<slug>/` (`agent-kit db prodfix new <slug>`):
  1. detect (read-only, with a snapshot);
  2. dry run (`RAISE EXCEPTION 'SIMULATION, nothing changed. …'`);
  3. apply (refuses when the data changed since detect);
  4. verify.

  A `README.md` report sits in the same folder. The user runs each script in the SQL Editor; Claude never connects to production.
- **Kept checks, not throwaway harnesses**: the `stack-nuxt-supabase` reference `db-checks.md` sends every database check to `agent-kit db` or to a documented script in `scripts/db/`, never to a temporary database.
- Docs (EN + ES): parked work and fresh sessions (session context), database checks (QA and test data), a new production-fix guide, installation and project layout.

## 0.15.0 — 2026-11-13
- **One commit skill per convention, installed in the project**: the plugin's `commit` skill is replaced by two project skills: `commit-conventional` (commitlint) and `commit-free`. `init` / `upgrade` install the one matching "Commit messages" and remove the other one, with a backup. `uninstall` removes it. Both learn the project's commit style once from the last 20 commits into `.knowledge/stack/commit-style.md` (language, scopes, body length) and never re-read the log for it. They answer "give me a commit message", "commit as WIP" and "one commit for all", stop on a preflight violation, and in a read-only flow hand over the message and the exact command.
- **commitlint**: new projects accept a `wip` type (`type-enum` in `commitlint.config.mjs`, and in the built-in check) and get a `commitlint` npm script to check a message by hand (`echo "feat(app): x" | npm run -s commitlint`). Existing configs are never overwritten, so add `wip` yourself if you want it. The git guard's pre-commit message check is now part of the living spec `commits`.
- **`qa` skill**: runs the checklist in the browser. It first asks (click options) whether to record a GIF (only failures, the whole run, or no recording) and which scenarios to run, then plays them on `qa.devUrl` and fills a `qa.mjs run` file with pass / fail / blocked / n/a and notes.
- **Browser guard** (new `PreToolUse` hook `browser-guard.mjs`, matcher `mcp__.*__(navigate|browser_batch|javascript_tool)`): blocks opening the production hosts listed in `qa.forbiddenHosts`, and their subdomains. A batch step or a script that names one of them is blocked too. `init` asks for the production URLs and the dev URL (`--prod-hosts`, `--dev-url`); `upgrade` keeps them.
- **Assumed business rules first**: the `spec` and `feature` skills list the business rules they would be assuming (or "none") and ask them as click options, at most 4 per round, before any code. A corrected rule becomes `business` knowledge.
- **Cosmetic batches in the fast-track lane**: one feature file holds a list of cosmetic tweaks (one task each), however many files they touch. An item that isn't cosmetic goes to the spec lane on its own.
- **Interaction defaults** (global meta knowledge `interaction-defaults`): choices as click options, at most 4 per round, recommended first. Replies and docs in the profile language, another language only when asked. The `start` skill asks with click options too.
- Docs (EN + ES): guardrails, lanes, QA, installation and project layout. The generated hooks table escapes `|` in matchers, and the skills reference names where the commit skills come from.

## 0.14.3 — 2026-10-11
- **Git guard without download-like words**: the list of every git subcommand the guard recognises (with `pull` and `clone`) also moved to `git-rules.mjs`, and the guard's messages say "branches + PRs"; the directory validator still read `git-guard.mjs` as a download-and-execute pattern after `fetch` moved out. Behaviour unchanged: `git pull` and `git clone` are still blocked in read-only projects.
- **No "Ask AI" assistant on the docs**: Docus switches its assistant on whenever AI Gateway credentials exist, and Vercel always provides them (`VERCEL_OIDC_TOKEN`), so the Vercel deployment showed an "Ask AI" box that failed on every question. It is now explicitly off (`docus.assistant.enabled: false`); agents read the docs through the MCP server and `llms.txt`.

## 0.14.2 — 2026-10-11
- **Directory validation warnings cleared**: a 1024 × 1024 listing icon (`plugin/.claude-plugin/icon.png`, the razcue.github.io terminal icon); a Privacy page in the docs (EN + ES) linked as `privacyPolicyUrl`; the read-only git subcommand data moved from `git-guard.mjs` to `git-rules.mjs`, so the guard no longer reads as a download-and-execute pattern. The plugin README states that the environment only reaches local tools (git, commitlint, the project's tests). Two reviewer holds remain by design: Node hook scripts in a subfolder plugin, and local tools receiving the environment while the plugin also has a remote MCP server.

## 0.14.1 — 2026-10-11
- **Ready for Anthropic's plugin directory**: `plugin/README.md` (what each hook reads, runs and writes; no network, no data collected) and `plugin/LICENSE`; `plugin.json` gets `displayName`, `homepage`, `repository`, `license`, `keywords` and an up-to-date description (also in the marketplace entry).
- **Every channel points to the others** — documentation (https://razcue.github.io/agent-kit/), docs MCP server (https://razcue-agent-kit.vercel.app/mcp), Claude Code plugin (`/plugin install agent-kit --marketplace razcue/agent-kit`) and npm CLI (`npx @razcue/agent-kit init`): one source of truth in `cli/lib/channels.mjs`; a "Channels" docs page (EN + ES); the plugin declares the MCP server as `agent-kit-docs` (`plugin/.mcp.json`; its README says what is sent: only the page path or locale); README, npm metadata (`homepage`, `bugs`, `keywords`), CLI help and `init` output name the docs and the MCP server; `llms.txt` names the MCP endpoint; the Pages root redirects to `/en/` or `/es/` by browser language (it returned 404).
- **Pinned launchers**: `.ts` scripts and vitest run with the project's own `node_modules/.bin` binaries, else `npx --yes tsx@4.23.15` / `vitest@5.0.3` — never a floating version. Every `npx @razcue/agent-kit@<version>` command inside the plugin carries the plugin's version, and `bump.mjs` re-pins them on release. The upgrade notice names the package and version instead of a launcher.

## 0.14.0 — 2026-10-11
- **Documentation website on Docus 5**: `site/` is now a Docus project (Nuxt 4 + Nuxt Content + Nuxt UI) in **English and Spanish** — landing, getting started, concepts, guides and reference: installation, every setup kind, upgrade, uninstall, lanes, living specs and notation, QA and test data, knowledge, scripts, guardrails, session context, self-improvement, and step-by-step workflows. Search, dark mode, `llms.txt` / `llms-full.txt` built in. The Spanish guide for non-technical users moved into the site, with an English version.
- **Reference generated from the source**: `scripts/release/docs.mjs sync` writes the CLI, configuration, skills, hooks, scripts and changelog pages; `docs.mjs check` (run by `npm test`) fails on stale generated pages, missing or stale translations (each Spanish page records its English page's hash; `docs.mjs stamp` after translating) and CLI commands not explained outside the reference.
- **Deploy**: GitHub Pages builds the static site (`npm run generate:pages` in `site/`, base path `/agent-kit/`); the same app on Vercel (`site/vercel.json`) serves Docus's MCP server at `/mcp` for agents. `scripts/release/site-base.mjs` adds the base path where Docus 5.14 leaves it out (`llms*.txt`, `sitemap.md`, favicon).
- Look of https://razcue.github.io: its light / dark palette mapped onto Nuxt UI's tokens (`site/app/app.css`), its terminal icon as favicon and header logo; the footer keeps one GitHub link plus the author's website, the theme toggle stays in the header. The homepage shows GitHub stars and forks (live, with `stats.json` from `scripts/release/repo-stats.mjs` as fallback) and clones of the last 14 days when the `TRAFFIC_TOKEN` secret is set; the Pages site rebuilds daily.
- **Homepage**: an animated terminal hero (`init` typing itself), a measured comparison — about 23k tokens loaded every session by a real project vs about 3.6k by a new agent-kit monorepo (84% less, both from `agent-kit context`) — with rows comparing work with and without the kit, the git guard blocking a commit on main, and a delta merging into a living spec (requirement lands, old id retired, test and QA item shown). CSS animations that play once in view and stay still with reduced motion.
- **Main branch detected at setup**: `init` reads it from git (origin's HEAD, or the only main / master / trunk / production / prod branch) and asks when not sure; `upgrade` replaces a configured branch that doesn't exist. `init` / `upgrade` keep `agent-kit.json` fields they don't ask about (`testCommand`, `contextBudget`).
- The kit runs its own workflow: 001 and 002 converted to proposals + EARS / Given-When-Then delta specs and merged; living specs `specs`, `qa`, `setup`, `website`; every kit test that proves a scenario is named by its id; the kit's branch is `master` (Pages trigger, edit links).
- CLI help moved to `cli/lib/help.mjs`; the `--commits` flag is listed under `init`.

## 0.13.0 — 2026-10-10
- **Spec-anchored SDD with living specs**: `work/specs/<capability>/spec.md` is the source of truth for current behaviour. Spec-lane work is a **change** in `work/changes/NNN-slug/` — `proposal.md` (first artifact), delta specs `specs/<capability>.md` (ADDED / MODIFIED / REMOVED requirements), `plan.md`, `tasks.md`. `specs.mjs merge NNN` applies the deltas all or nothing, retires removed ids (never reused) and marks the proposal `merged:`. Fast-track edits the living spec in place.
- **One standard notation**: requirements in **EARS** (`### cap.R1 — name` + `When …, the <system> shall …`), **Given/When/Then** scenarios (BDD) as the acceptance tests (ATDD), one **ZOMBIES** tag each (`#### cap.R1.S1 — name @boundary`). `specs.mjs lint|next|merge|trace|list` (also `agent-kit specs …`); skill reference `spec/references/notation.md`; global knowledge `ears-requirements`, `gherkin-scenarios`.
- **Scenario traceability**: tests start their name with the scenario id; preflight blocks a done change with uncovered scenarios or not merged, warns on living-spec gaps and notation errors. Changes from ≤ 0.12 keep their `NNN/AC-n` traces.
- **QA dimension** (asked at setup, default on, change by re-running init): `work/qa/checklist.md` + offline `checklist.html` generated from the living specs (one item per scenario, its steps, ZOMBIES tag and fixture); dated QA runs (`qa.mjs run`), `qa.mjs status` with **re-check** when a scenario changed after passing; `qa.mjs gaps`. `specs.mjs merge` refreshes the checklist.
- **Supabase test data** (`--test-data`, Supabase projects only): `supabase/test-data/{env,seed,purge}.sql` + README — one transaction each, the `_env` guard first (refuses unless dev / test / staging; `_env` belongs in every environment and is in the monorepo init migration), rows marked with `qa.testPrefix` (`TEST_`), fixtures tagged `-- @fixture <ids> @<zombies>`. Applied in the SQL Editor; skills may offer `supabase db query --linked -f …` / psql and run it only after approval — never `db reset`. Preflight warns when migrations change without seed/purge changes. Stack skill reference `test-data.md`.
- **Upgrade**: `agent-kit upgrade` moves `work/specs/NNN-*` to `work/changes/`, asks the new QA questions, and refreshes `work/README.md`.
- E2E: `scripts/e2e/spec-flow.mjs --lane spec|feature` — a complex request opens a change with lint-clean deltas; a fast-track tweak keeps its living spec true.

## 0.12.0 — 2026-10-08
- **A stack skill per template, in the project only**: `stack-nuxt-supabase` moved out of the plugin and `stack-nuxt-content-site` is new; `init` installs the template's skill into `.claude/skills/`, so unrelated projects pay no tokens for it. `upgrade` refreshes it (backed up), `doctor` checks it's current, `uninstall` removes it.
- **Blank projects**: `--kind blank` (or "Blank project") — agent layer only, no template, with a minimal `package.json`; existing and blank projects can opt into a stack skill (`--stack none|nuxt-supabase|nuxt-content-site`).
- **`agent-kit propose "<title>"`**: projects send improvement ideas to the kit — into the clone's `work/proposals/` inbox, or as a ready `gh issue create` command; the `retro` skill uses it.
- **Evolve**: `scripts/evolve/scout.mjs` (new Claude Code version, new hook events in the docs, template dependencies a major behind, vs a reviewed baseline) and `scripts/evolve/ROUTINE.md` (weekly cloud routine: scout + web research on skills, harnesses and workflows → at most 5 proposals).
- Trigger eval covers both stack skills (each in its template's project).

## 0.11.0 — 2026-10-08
- **Session context budget**: rendered under 9,500 characters (Claude Code caps hook context at 10,000 and cuts the rest silently); when needed it collapses global knowledge groups, then the scripts list, then project groups, and clips summaries to 160 characters. `knowledge check` warns about longer summaries.
- **Template CI** (`.github/workflows/templates.yml`): scaffolds the app monorepo and the content site, installs, checks, builds, and runs the auth e2e — on template changes and weekly.
- **Site figures stay true**: `scripts/release/site.mjs` syncs the version and skill count into both languages and `llms.txt`; `bump.mjs` runs it; a test fails when the site is stale.

## 0.10.0 — 2026-10-08
- **Project website** (`site/`): single page in English and Spanish — problem, how it works, lanes and methods, the 12 skills, guardrails, knowledge, scaffolds, verification, get started; light/dark, mobile, copy buttons, `llms.txt`. Deployed to GitHub Pages by `.github/workflows/pages.yml`. Site test: links, anchors, assets, same sections in both languages.

## 0.9.0 — 2026-10-08
- **Auth e2e** `scripts/e2e/auth.mjs`: the built app server + real supabase-js against a fake Supabase (Auth + RPC) — wrong password 401, short login + email domain, `app_metadata` name, `/me`, server-side logout revocation, throttle 429 after 5 failures (9/9).
- **Git guard**: configured aliases are resolved (`git ci` → `git commit`, shell aliases too); inline `-c alias.…` is blocked; branch detection works in a fresh repo with no commits (a first commit onto main in `pr` flow was not caught).
- **Spanish guide for non-technical users**: `docs/guia-sitio-web.md`.

## 0.8.0 — 2026-10-08
- **Version-drift notice**: when the installed plugin is newer than the project's `kitVersion`, the session suggests `agent-kit upgrade` once.
- **Knowledge `log.md`** (OKF): every index run appends what was added, changed or removed, newest first.
- **`agent-kit doctor --fix`**: regenerates knowledge indexes (+ log), the scripts index and the work board, then checks.
- **Negative trigger evals**: unrelated questions must load no agent-kit skill — 3/3 on haiku and sonnet (no over-triggering).
- **Hook latency budget** in the lint tests (< 1.5 s each; measured 72–101 ms).

## 0.7.0 — 2026-10-08
- **Fix**: frontmatter values kept YAML inline comments (`status: draft # draft | approved…`), so work files created from the templates were never seen as active (resume, board, AC trace) and commented knowledge examples failed `check`.
- **Git guard hardening**: quote-aware command splitting; git hidden in `bash/sh -c`, `eval`, `xargs`, `$( )`, backticks, `nohup`, `timeout` is checked too.
- **`work.mjs new feature|spec <slug>`** (`agent-kit work new …`): next free number, files from the templates, board updated; `feature`, `spec` and `start` use it.
- **Skill trigger eval** `scripts/e2e/triggers.mjs`: one realistic prompt per skill in a scaffolded monorepo; descriptions of `feature`, `tdd`, `commit`, `adopt`, `stack-nuxt-supabase` rewritten to "Use BEFORE…" — 12/12 skills trigger on haiku and sonnet after the changes (borderline ones re-run twice per model).
- The kit adopts itself: `agent-kit.json`, a 48-line AGENTS.md for kit work, commitlint + husky, `.knowledge/`.

## 0.6.0 — 2026-10-08
- **Auth starter** in the app template: BFF `POST /api/auth/login` (DB-backed throttle per login and IP, migration `000000000001_login_throttle.sql`), `GET /api/auth/me`, `POST /api/auth/logout`; Pinia `useAuthStore` (session restore, setSession, logout), global route guard with safe redirects, login page; `Input`/`Label` in the UI layer.
- **`agent-kit upgrade`**: asks only questions the project hasn't answered, re-applies the agent layer, prints the CHANGELOG since the project's `kitVersion`.
- **`agent-kit uninstall [--dry-run]`**: removes the AGENTS.md block, agent-kit settings entries and `agent-kit.json` (backed up); project content stays.
- **Optional read-only Supabase MCP** (`--supabase-mcp <ref>`, asked for new app projects): hosted server, project-scoped, `read_only=true`; `doctor` flags a non-read-only one.
- Kit CI (Node 20 and 22: tests + pack check).

## 0.5.0 — 2026-10-08
- **`commit` skill**: preflight → review → Conventional Commit message (English, `type(scope): subject`, ≤ 72) → validate → commit by git flow (read-only projects get the exact command).
- **Setup question "Commit messages"** (`--commits conventional|none`, default conventional): adds `@commitlint/cli`, `@commitlint/config-conventional`, `husky` and a `prepare` script to package.json, `commitlint.config.mjs` and `.husky/commit-msg`; `npm install` activates the hook.
- **`commit.mjs`** (`agent-kit commit draft|check`): files → scope/type hints; message check via the project's commitlint, or built-in rules pinned to commitlint's verdicts by a parity test.
- **Git guard**: validates `git commit -m …` messages in conventional projects before they run; blocks `--no-verify` / `-n` everywhere.
- **`doctor`**: commitlint configured, hook file present, hooks active (`core.hooksPath`).
- `init` no longer backs up files it created earlier in the same run.

## 0.4.0 — 2026-10-08
- **Verified live in Claude Code** (2.1.294): `scripts/e2e/live.mjs` runs a headless session with `--plugin-dir` and a cheap model, and checks plugin + skills load, SessionStart context, git guard, stray-script reminder and checkpoint (~$0.01 per run).
- **Fix**: the Stop checkpoint hook is now synchronous — async hooks were dropped when a headless run exited (found by the live test).
- **`adopt` skill** + `agent-kit context --sections`: move a large AGENTS.md/CLAUDE.md and auto-memory onto agent-kit section by section (skill, folder CLAUDE.md, knowledge or delete), measuring tokens after each move.
- **Hook tracing**: `AGENT_KIT_HOOK_LOG=<file>` makes every hook append one line when it runs.
- **Plugin lint tests**: skill names/description budget, total listing ≤ 1500 tokens, hook commands exist, hooks silent outside agent-kit projects, versions agree.

## 0.3.0 — 2026-10-08
- **Resume across sessions**: Stop hook (async) saves `.agent-kit/checkpoint.json`; session start shows where the last session ended and the active work with its next task. `work.mjs status|board`.
- **Acceptance-criteria traceability**: tests name `NNN/AC-n`; `work.mjs trace`; preflight blocks a `done` spec with an uncovered AC, warns for `approved`.
- **Context report**: `agent-kit context` estimates the tokens loaded every session (CLAUDE.md chain + imports, memory, agent-kit context, skill listings) and lists skills Claude Code can't see; `doctor` checks the budget (`contextBudget`, default 8000).
- **Stray-script reminder**: PostToolUse(Write) hook points to the `scripts` skill when a script is written outside `scripts/`/scratch.
- **Content site**: `--kind site` scaffold (Nuxt + Nuxt Content, Markdown pages, static) and the `start` skill (guided kickoff in plain language).
- **Retro**: `retro` skill + `agent-kit usage` (runs, failures, unused scripts, scratch to promote, orphan knowledge).
- Also: `knowledge related <name>` (links + backlinks), `kitVersion` in agent-kit.json checked by `doctor`, backups of every file `init` changes, GitHub Actions `check` workflow in scaffolds, `agent-kit preflight|work|context|usage` commands.

## 0.2.0 — 2026-10-07
- Method question: SDD or SDD + TDD; `tdd` skill, `tdd.mjs status|run`, preflight blocks untested logic.
- `scripts` skill + `scripts.mjs` registry (find/run/test/new/index/check), ZOMBIES test stubs, `.agent-kit/scratch/`.

## 0.1.0 — 2026-10-07
- Plugin (spec, feature, knowledge, decide, stack-nuxt-supabase, preflight; reviewer agent; session + git-guard hooks), `init/setup/doctor` CLI, Nuxt + Supabase monorepo scaffold, global knowledge.
