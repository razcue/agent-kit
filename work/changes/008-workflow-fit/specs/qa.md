# Delta — qa

## ADDED Requirements

### qa.R12 — QA run in the browser
When the user asks to QA or test against the checklist, the `qa` skill shall ask whether to record the browser run as a GIF before it opens the browser, run the chosen scenarios on `qa.devUrl`, and record each result (pass, fail, blocked, n/a) in a `qa.mjs run` file.

#### qa.R12.S1 — Recording asked first @simple
- Given a project with a QA checklist and `qa.devUrl` `http://localhost:3000`
- When the user says "run the checklist in Chrome"
- Then the first question asks whether to record the run, before any browser tool is called

#### qa.R12.S2 — Results recorded @one
- Given the user declined recording and 3 scenarios were chosen
- When the run ends with 2 passed and 1 failed
- Then `work/qa/runs/<date>.md` has 2 `pass` and 1 `fail` with what was seen, and no GIF was made

#### qa.R12.S3 — No dev URL @exception
- Given `qa.devUrl` is not set
- When a QA run starts
- Then the skill asks for the URL and stores it in `agent-kit.json`, before opening the browser

### qa.R13 — Production and dev URLs at setup
When `init` runs, the CLI shall ask for the production URLs Claude must never open in a browser and for the dev URL, and store their hosts in `qa.forbiddenHosts` and the URL in `qa.devUrl` (flags `--prod-hosts a,b` and `--dev-url`).

#### qa.R13.S1 — URLs stored as hosts @simple
- Given a new project
- When `init --yes --prod-hosts https://erp.example.com/app,shop.example.com --dev-url http://localhost:3000` runs
- Then `qa.forbiddenHosts` is `["erp.example.com", "shop.example.com"]` and `qa.devUrl` is `http://localhost:3000`

#### qa.R13.S2 — Nothing given @zero
- Given a new project
- When `init --yes` runs without the flags
- Then `qa.forbiddenHosts` is `[]` and `qa.devUrl` is `http://localhost:3000`

#### qa.R13.S3 — Re-run keeps the list @boundary
- Given `qa.forbiddenHosts` `["erp.example.com"]`
- When `upgrade --yes` runs
- Then the list is unchanged

### qa.R14 — Browser guard
If a browser tool call would open a host listed in `qa.forbiddenHosts` or one of its subdomains, then the `browser-guard` hook shall block the call and name the host. Outside agent-kit projects it stays silent and never fails.

#### qa.R14.S1 — Navigation blocked @simple
- Given `qa.forbiddenHosts` `["erp.example.com"]`
- When `navigate` is called with `https://erp.example.com/#despacho`
- Then the hook blocks it with a message naming `erp.example.com`

#### qa.R14.S2 — Subdomain and bare host @boundary
- Given the same list
- When `navigate` gets `app.erp.example.com` (no protocol), or `https://myerp.example.com`
- Then the first is blocked and the second is allowed

#### qa.R14.S3 — Inside a batch @many
- Given the same list
- When `browser_batch` has a click followed by a `navigate` to `https://erp.example.com`
- Then the whole batch is blocked

#### qa.R14.S4 — Script naming the host @interface
- Given the same list
- When `javascript_tool` code contains `erp.example.com`
- Then the call is blocked

#### qa.R14.S5 — Local dev allowed @one
- Given the same list
- When `navigate` gets `http://localhost:3000`
- Then the call is allowed

#### qa.R14.S6 — No list or no project @zero
- Given a project with no `qa.forbiddenHosts`, or a folder that isn't an agent-kit project
- When `navigate` gets any URL
- Then the call is allowed and nothing is printed

#### qa.R14.S7 — Bad input @exception
- Given hook input that isn't JSON or has no URL
- When the hook runs
- Then it exits 0 without output
