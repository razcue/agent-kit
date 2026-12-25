// Which git commands never change a repository: data for the git guard (git-guard.mjs).
// Subcommands that never change the repo, whatever their arguments.
export const READ_ONLY = new Set([
  "status", "diff", "log", "show", "grep", "blame", "shortlog", "describe", "rev-parse",
  "rev-list", "ls-files", "ls-tree", "ls-remote", "cat-file", "for-each-ref", "show-ref",
  "merge-base", "name-rev", "check-ignore", "help", "version", "cherry", "archive", "fetch", "whatchanged",
])

// `git config` options that don't write; with one of them or none, a single key is a read.
const CONFIG_READ = /^(--global|--system|--local|--worktree|--show-origin|--show-scope|--includes|--null|-z|--bool|--int|--path|--type=.*)$/

// Read-only only with these first arguments (or none).
export const READ_ONLY_FORMS = {
  branch: (a) =>
    a.some((x) => /^(-l|--list|--contains|--no-contains|--merged|--no-merged|--points-at)$/.test(x)) ||
    a.every((x) => /^(-a|-r|-v|-vv|--all|--remotes|--show-current|--no-color|--format=.*|--sort=.*)$/.test(x)),
  tag: (a) => a.length === 0 || ["-l", "--list", "-n"].includes(a[0]),
  stash: (a) => ["list", "show"].includes(a[0]),
  remote: (a) => a.length === 0 || ["-v", "show", "get-url"].includes(a[0]),
  worktree: (a) => a[0] === "list",
  config: (a) => a.some((x) => ["--get", "--get-all", "--list", "-l", "--get-regexp"].includes(x)) ||
    (a.filter((x) => !x.startsWith("-")).length === 1 && a.every((x) => !x.startsWith("-") || CONFIG_READ.test(x))),
  apply: (a) => a.some((x) => ["--check", "--stat", "--numstat", "--summary"].includes(x)) && !a.includes("--apply"),
  reflog: (a) => !["expire", "delete"].includes(a[0]),
  notes: (a) => a.length === 0 || ["list", "show"].includes(a[0]),
}

/** `git <cmd> --help`, or `-h` alone, only prints help. */
export const asksHelp = (a) => a[0] === "--help" || (a.length === 1 && a[0] === "-h")

// Every subcommand the guard recognises (aliases resolve only to these).
export const KNOWN = new Set([
  ...READ_ONLY, ...Object.keys(READ_ONLY_FORMS), "add", "commit", "push", "reset", "restore", "checkout", "switch",
  "rebase", "merge", "cherry-pick", "clean", "revert", "pull", "rm", "mv", "am", "apply", "init", "clone", "gc",
  "prune", "update-ref", "filter-branch", "bisect", "submodule", "tag", "stash", "worktree", "sparse-checkout",
])
