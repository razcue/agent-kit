---
capability: guardrails
---

# Guardrails

## Purpose
Which git commands the guard lets through and blocks.

## Requirements

### guardrails.R1 — Reading is never blocked
While the git flow is read-only, the git guard shall allow the forms of a git command that only read.

#### guardrails.R1.S1 — Read-only forms @many
- Given a read-only project
- When the agent runs `git cherry`, `git archive HEAD`, `git apply --check x.patch`, `git config user.name` or `git mv --help`
- Then each one is allowed

#### guardrails.R1.S2 — The writing forms stay blocked @exception
- Given a read-only project
- When the agent runs `git apply x.patch`, `git apply --check --apply x.patch`, `git config user.name Ana`, `git config --unset user.name` or `git commit -m "--help"`
- Then each one is blocked

### guardrails.R2 — Scratch repositories
While the git flow is read-only, the git guard shall allow `git init` only when its target is inside `.agent-kit/scratch/` or the system's temporary folder.

#### guardrails.R2.S1 — Init in scratch @simple
- Given a read-only project
- When the agent runs `git init -q .agent-kit/scratch/r`
- Then it is allowed

#### guardrails.R2.S2 — Init elsewhere or unknown @exception
- Given a read-only project
- When the agent runs `git init`, `git init ../other` or `git init "$DIR"`
- Then each one is blocked
