---
capability: lanes
---

# Lanes

## Purpose
How the work lanes (spec, fast-track) and the kit's skills behave with the user: which assumptions need approval, what fits the fast-track lane, and how questions and replies are written.

## Requirements

### lanes.R1 — Assumed business rules approved first
When the spec or feature skill would write code that depends on a business rule the user did not state and no knowledge entry records, the skill shall list each assumed rule as a click-option question, at most 4 per round, and write no code until every rule is answered.

#### lanes.R1.S1 — Assumptions asked before code @simple
- Given a request "contra-entrega invoices can be collected from the Facturas page" with no knowledge entry on contra entrega
- When the skill plans the work
- Then the proposal or feature file has an "Assumed business rules" list, and the user gets them as click-option questions before any code file changes

#### lanes.R1.S2 — Nothing assumed @zero
- Given a request whose rules are all stated or in knowledge
- When the skill plans the work
- Then the list says "none" and no question is asked

#### lanes.R1.S3 — Rule corrected @exception
- Given the user answers an assumed rule with "No, that's not how we work: …"
- When the answer is recorded
- Then the corrected rule replaces the assumption in the file and is saved as a `business` knowledge entry

#### lanes.R1.S4 — More than four @boundary
- Given 6 assumed rules
- When they are asked
- Then they go in two rounds, 4 then 2

### lanes.R2 — Batched cosmetic tweaks
Where every item of a request is cosmetic (no schema, permission, money or business-rule change), the feature skill shall hold all items in one feature file with one task each, however many files they touch.

#### lanes.R2.S1 — A list of tweaks @many
- Given a request with 6 bullets of label, spacing and column-order changes over 5 files
- When the feature skill starts
- Then one feature file has 6 tasks, each ticked with its own evidence

#### lanes.R2.S2 — One item is not cosmetic @exception
- Given 5 cosmetic bullets and 1 that changes who may cancel an invoice
- When the lane is checked
- Then the 5 stay in the feature file and the permission item goes to the spec lane, as stated to the user in one line

### lanes.R3 — Click-option questions
The kit's skills shall ask the user's choices through click options (AskUserQuestion), with at most 4 questions per round and the recommended option first.

#### lanes.R3.S1 — Rule shipped as global knowledge @interface
- Given the plugin's global knowledge
- When the meta index is read
- Then it has an `interaction-defaults` entry stating click options, at most 4 per round, recommended first

#### lanes.R3.S2 — Skills that ask follow it @boundary
- Given the `start`, `spec`, `feature` and `qa` skills
- When their text is read
- Then each one that asks the user questions says to use click options with at most 4 per round

### lanes.R4 — Reply language
The agent shall write explanations and docs in the profile language and use another language only when the user asks for it, for that answer or document.

#### lanes.R4.S1 — Spanish only when asked @boundary
- Given a profile with replies in English and a user who writes a prompt in Spanish without asking for Spanish
- When the agent explains a business problem
- Then the explanation is in English; after "explícamelo en español" that answer is in Spanish
