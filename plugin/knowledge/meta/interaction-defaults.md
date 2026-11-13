---
name: interaction-defaults
title: Questions as click options, replies in the profile language
type: rule
status: active
tags: [workflow, questions, language]
summary: Ask choices as click options (AskUserQuestion), at most 4 per round, recommended first; explain and write docs in the profile language, another language only when the user asks.
---

**Questions.** Every choice the user makes goes through click options (AskUserQuestion), not a question at the end of a long message:
- At most 4 questions per round; more rounds when needed. The recommended option comes first and says so.
- Each question stands on its own: it names what it is about, because the dialog may hide the text before it.
- Ideas or proposals: a short list to pick from; the ones not chosen are saved (e.g. `ideas.md`) instead of lost.

**Language.** Replies, explanations and docs are written in the profile language (`language` in `agent-kit.json`). Use another language only when the user asks ("explícamelo en español"), and only for that answer or document. A prompt written in another language is not a request to switch. Domain terms keep their original spelling (`contra entrega`, `cierre diario`).

See [[work-lanes]].
